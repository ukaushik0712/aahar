import { UserRole } from '@aahar/proto/auth/v1';
import type { CartService } from '@aahar/proto/cart/v1';
import { parseEnvNumber, parseEnvString } from '@aahar/util/env';

export const dragonfly = {
	host: parseEnvString('AAHAR_CART_DRAGONFLY_HOST', 'localhost'),
	port: parseEnvNumber('AAHAR_CART_DRAGONFLY_PORT', 6379)
} as const;

export const server = {
	port: parseEnvNumber('AAHAR_CART_SERVER_PORT', 3007),
	host: parseEnvString('AAHAR_CART_SERVER_HOST', '127.0.0.1'),
	rbac: {
		getCart: UserRole.STUDENT,
		addItem: UserRole.STUDENT,
		updateItemQuantity: UserRole.STUDENT,
		clearCart: UserRole.STUDENT
	} satisfies Record<keyof typeof CartService.method, UserRole>,

	// TODO: replace with config keys in redis for admin dashboard
	pricing: {
		taxesCalculator: (subTotal: bigint, packagingFee: bigint, discount: bigint): bigint => {
			// below is only a real-world example and can be changed according to need
			// 5% of taxable amount = GST, 2.5% = SGST

			// the logic here uses a basis point (1/100 of 1%) to prevent any fractions, avoiding `number`'s due to floating point inconsistencies

			let taxableAmount = subTotal + packagingFee - discount;

			taxableAmount = taxableAmount < 0n ? 0n : taxableAmount; // clamp at >= 0n

			const gst = taxableAmount * 500n; // 5% translates to 500n (acc to the basis point)
			const sgst = taxableAmount * 250n;

			return (gst + sgst + 5000n) / 10000n;
		},
		otherFeesCalculator: (subTotal: bigint, packagingFee: bigint, discount: bigint, taxes: bigint): bigint => {
			// can be used to calculate fees such as convenience fee
			// for eg, convenience fee is 10% of sub total, or 15 rupees, which ever is higher, as shown below

			let taxableAmount = subTotal + packagingFee - discount;

			taxableAmount = taxableAmount < 0n ? 0n : taxableAmount; // clamp at >= 0n

			const fee = (taxableAmount * 1000n) / 10000n;

			return fee > 1500n ? 1500n : fee;
		}
	}
} as const;

export const clients = {
	catalog: parseEnvString('AAHAR_CART_CLIENTS_CATALOG_BASEURL', 'http://127.0.0.1:3006')
};
