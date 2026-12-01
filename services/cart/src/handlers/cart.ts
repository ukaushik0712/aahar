import {
	AddItemResponseSchema,
	type CartItem,
	CartItemModifierSchema,
	CartItemSchema,
	CartService,
	ClearCartResponseSchema,
	GetCartResponseSchema,
	UpdateItemQuantityResponseSchema
} from '@aahar/proto/cart/v1';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { Code, ConnectError, type ConnectRouter } from '@connectrpc/connect';
import { catalogClient } from '../clients/catalog.js';
import { kAuthContext } from '../interceptors/auth.gate.js';
import { redis } from '../redis/client.js';
import { generateCartItemId, generateCartPriceBreakdown } from '../services/cart.service.js';

export default (router: ConnectRouter) =>
	router.service(CartService, {
		async getCart(_, ctx) {
			const user = ctx.values.get(kAuthContext);
			if (!user?.userId) throw new ConnectError('User not logged in.', Code.PermissionDenied);

			const bytes = await redis.hgetBuffer(`cart:${user.userId}`, 'data');
			if (!bytes) throw new ConnectError('No cart found.', Code.NotFound);

			const data = fromBinary(GetCartResponseSchema, bytes);

			return data;
		},

		async addItem(req, ctx) {
			const user = ctx.values.get(kAuthContext);
			if (!user?.userId) throw new ConnectError('User is not logged in.', Code.PermissionDenied);

			const { itemId, quantity, modifiers: selectedModifierIds } = req;

			const catalogData = await catalogClient.getItem({ id: itemId, includeModifiers: true });
			if (!catalogData.item?.isAvailable) throw new ConnectError('Item does not exist or is unavailable.', Code.NotFound);

			const selectedSet = new Set(selectedModifierIds);
			const validatedModifiers: { modifierId: string; name: string; priceDelta: bigint }[] = [];
			let matchedModifiersCount = 0;

			for (const modifierGroup of catalogData.modifierGroups) {
				let groupSelectedCount = 0;

				for (const modifier of modifierGroup.modifiers) {
					if (selectedSet.has(modifier.id)) {
						if (!modifierGroup.isAvailable)
							throw new ConnectError(`Modifier group "${modifierGroup.name}" is unavailable.`, Code.InvalidArgument);
						if (!modifier.isAvailable) throw new ConnectError(`Modifier "${modifier.name}" is unavailable.`, Code.InvalidArgument);

						groupSelectedCount++;
						matchedModifiersCount++;

						validatedModifiers.push({
							modifierId: modifier.id,
							name: modifier.name,
							priceDelta: modifier.priceDelta
						});
					}
				}

				if (groupSelectedCount < modifierGroup.minSelections || groupSelectedCount > modifierGroup.maxSelections)
					throw new ConnectError(
						`Invalid selection for modifier group "${modifierGroup.name}". Allowed selections: ${modifierGroup.minSelections} (min), ${modifierGroup.maxSelections} (max); given: ${groupSelectedCount}`,
						Code.InvalidArgument
					);
			}

			if (matchedModifiersCount !== selectedModifierIds.length)
				throw new ConnectError('One or more modifiers do not belong to this item.', Code.InvalidArgument);

			const cartItemId = generateCartItemId(itemId, selectedModifierIds);

			for (let attempt = 0; attempt < 4; attempt++) {
				const existingBytes = await redis.hmgetBuffer(`cart:${user.userId}`, 'data', 'ver');

				let currentItems: CartItem[] = [];

				if (existingBytes?.[0]) {
					const existingCart = fromBinary(GetCartResponseSchema, existingBytes[0]);
					currentItems = existingCart.items;
				}

				const alreadyExistsIndex = currentItems.findIndex((val) => val.cartItemId === cartItemId);
				if (alreadyExistsIndex > -1) {
					currentItems[alreadyExistsIndex].quantity += quantity;

					if (currentItems[alreadyExistsIndex].quantity > 50)
						throw new ConnectError('Individual item quantity cannot exceed 50.', Code.InvalidArgument);
				} else {
					if (currentItems.length >= 50) throw new ConnectError('Items cannot exceed 50.', Code.InvalidArgument);

					currentItems.push(
						create(CartItemSchema, {
							cartItemId,
							itemId: catalogData.item.id,
							itemName: catalogData.item.name,
							itemBasePrice: catalogData.item.basePrice,
							itemPackagingFee: catalogData.item.packagingFee,
							quantity,
							modifiers: validatedModifiers.map((m) => create(CartItemModifierSchema, m))
						})
					);
				}

				const priceBreakdown = generateCartPriceBreakdown(currentItems);

				const updatedCart = create(GetCartResponseSchema, {
					items: currentItems,
					breakdown: priceBreakdown
				});

				const res = await redis.casSet(
					`cart:${user.userId}`,
					existingBytes?.[1]?.toString() ?? '0',
					Buffer.from(toBinary(GetCartResponseSchema, updatedCart)),
					7200
				);

				if (res === 1)
					return create(AddItemResponseSchema, {
						breakdown: priceBreakdown
					});
				else continue;
			}

			throw new ConnectError('Cart update conflict, please try again later.', Code.Aborted);
		},

		async updateItemQuantity(req, ctx) {
			const user = ctx.values.get(kAuthContext);
			const { cartItemId, quantity } = req;

			if (!user?.userId) throw new ConnectError('User is not logged in.', Code.PermissionDenied);

			for (let attempt = 0; attempt < 4; attempt++) {
				const bytes = await redis.hmgetBuffer(`cart:${user.userId}`, 'data', 'ver');
				if (!bytes?.[0]) throw new ConnectError('No cart found.', Code.NotFound);

				const data = fromBinary(GetCartResponseSchema, bytes[0]);
				const existingVer = bytes?.[1]?.toString() ?? '0';

				const currentItems: CartItem[] = [];

				if (!data.items.find((m) => m.cartItemId === cartItemId)) throw new ConnectError('Item is not in cart.', Code.NotFound);

				for (const item of data.items) {
					if (item.cartItemId === cartItemId) {
						if (quantity === 0) continue;
						else
							currentItems.push({
								...item,
								quantity
							});
					} else currentItems.push(item);
				}

				const priceBreakdown = generateCartPriceBreakdown(currentItems);

				if (!currentItems.length) {
					const res = await redis.casDel(`cart:${user.userId}`, existingVer);

					if (res === 1) return create(UpdateItemQuantityResponseSchema, { breakdown: priceBreakdown });
					else continue;
				} else {
					const newBytes = toBinary(
						GetCartResponseSchema,
						create(GetCartResponseSchema, {
							items: currentItems,
							breakdown: priceBreakdown
						})
					);

					const res = await redis.casSet(`cart:${user.userId}`, existingVer, Buffer.from(newBytes), 7200);

					if (res === 1) return create(UpdateItemQuantityResponseSchema, { breakdown: priceBreakdown });
					else continue;
				}
			}

			throw new ConnectError('Cart update conflict, please try again later.', Code.Aborted);
		},

		async clearCart(_, ctx) {
			const user = ctx.values.get(kAuthContext);
			if (!user?.userId) throw new ConnectError('User is not logged in.', Code.PermissionDenied);

			const data = await redis.del(`cart:${user.userId}`);

			if (!data) throw new ConnectError('User has no cart.', Code.NotFound);

			return create(ClearCartResponseSchema, {});
		}
	});
