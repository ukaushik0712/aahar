import { createHash } from 'node:crypto';
import type { CartItem } from '@aahar/proto/cart/v1';
import { server } from '../config.js';

export function generateCartItemId(itemId: string, modifierIds: string[]) {
	const sorted = [...modifierIds].sort().join(':');
	const input = sorted ? `${itemId}:${sorted}` : itemId;

	return createHash('sha256').update(input).digest('hex').slice(0, 32);
}

/**
 * Generate a breakdown for the entire cart.
 */
export function generateCartPriceBreakdown(items: CartItem[]) {
	let subTotal = 0n;
	let packagingFee = 0n;
	const discount = 0n; // TODO: implement discounts

	for (const item of items) {
		let unitPrice = item.itemBasePrice;

		for (const modifier of item.modifiers) {
			unitPrice += modifier.priceDelta;
		}

		unitPrice = unitPrice < 0n ? 0n : unitPrice; // clamp at >= 0n
		subTotal += unitPrice * BigInt(item.quantity);
		packagingFee += item.itemPackagingFee * BigInt(item.quantity);
	}

	const taxes = server.pricing.taxesCalculator(subTotal, packagingFee, discount);
	const otherFees = server.pricing.otherFeesCalculator(subTotal, packagingFee, discount, taxes);

	let grandTotal = subTotal + packagingFee - discount + taxes + otherFees;

	grandTotal = grandTotal < 0n ? 0n : grandTotal;

	return {
		subTotal,
		packagingFee,
		discount,
		taxes,
		otherFees,
		grandTotal
	};
}
