import { Redis, type Result } from 'ioredis';
import { dragonfly } from '../config.js';
import { logger } from '../logger.js';

export const redis = new Redis({
	host: dragonfly.host,
	port: dragonfly.port,
	enableOfflineQueue: false,
	maxRetriesPerRequest: 3
});

redis.on('ready', () => logger.info('Redis connnected'));
redis.on('error', (err) => logger.error({ err }, 'Redis error'));

/**
 * Check-and-Swap (CAS) commands for atomic Read/Write ops.
 */
redis.defineCommand('casSet', {
	numberOfKeys: 1,
	lua: `
		local key = KEYS[1]
		local expectedVer = ARGV[1]
		local data = ARGV[2]
		local ttl = tonumber(ARGV[3])

		local currentVer = redis.call('HGET', key, 'ver')

		if not currentVer then
			if expectedVer ~= '0' then
				return 0
			end
		elseif currentVer ~= expectedVer then
			return 0
		end

		local nextVer = tostring(tonumber(expectedVer) + 1)

		redis.call('HSET', key, 'data', data, 'ver', nextVer)
		redis.call('EXPIRE', key, ttl)

		return 1
	`
});

redis.defineCommand('casDel', {
	numberOfKeys: 1,
	lua: `
		local key = KEYS[1]
		local expectedVer = ARGV[1]

		local currentVer = redis.call('HGET', key, 'ver')
		
		if not currentVer or currentVer ~= expectedVer then
			return 0
		end

		redis.call('DEL', key)

		return 1
	`
});

declare module 'ioredis' {
	interface RedisCommander<Context> {
		casSet(key: string, expectedVer: string, data: Buffer, ttl: number): Result<number, Context>;
		casDel(key: string, expectedVer: string): Result<number, Context>;
	}
}
