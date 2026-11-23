import { UserRole } from '@aahar/proto/auth/v1';
import type { CartService } from '@aahar/proto/cart/v1';
import { parseEnvNumber, parseEnvString } from '@aahar/util/env';

export const dragonfly = {
	host: parseEnvString('AAHAR_CART_DRAGONFLY_HOST', 'localhost'),
	port: parseEnvNumber('AAHAR_CART_DRAGONFLY_PORT', 6379),
	username: parseEnvString('AAHAR_CART_DRAGONFLY_USERNAME', 'admin')
} as const;

export const server = {
	port: parseEnvNumber('AAHAR_CART_SERVER_PORT', 3007),
	host: parseEnvString('AAHAR_CART_SERVER_HOST', '127.0.0.1'),
	rbac: {
		getCart: UserRole.STUDENT,
		addItem: UserRole.STUDENT,
		updateItemQuantity: UserRole.STUDENT,
		removeItem: UserRole.STUDENT,
		clearCart: UserRole.STUDENT
	} satisfies Record<keyof typeof CartService.method, UserRole>,

	// TODO: replace with config keys in redis for admin dashboard
	pricing: {
		// biome-ignore lint/correctness/noUnusedFunctionParameters: TBD
		taxesCalculator: (subTotal: bigint, packagingFee: bigint, discount: bigint) => {
			// use the above to calculate the final tax,
			// for eg, GST on subtotal, on packaging fee, etc
			return 0;
		},
		// biome-ignore lint/correctness/noUnusedFunctionParameters: TBD
		otherFeesCalculator: (subTotal: bigint, packagingFee: bigint, discount: bigint, taxes: bigint) => {
			// can be used to calculate fees such as convenience fee
			// for eg, convenience fee is 10% of sub total, or 15 rupees, which ever is higher.
			return 0;
		}
	}
} as const;

export const clients = {
	catalog: parseEnvString('AAHAR_CART_CLIENTS_CATALOG_BASEURL', 'http://127.0.0.1:3006')
};
