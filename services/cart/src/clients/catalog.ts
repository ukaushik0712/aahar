import { CatalogService } from '@aahar/proto/catalog/v1';

import { type Client, createClient } from '@connectrpc/connect';
import { createConnectTransport } from '@connectrpc/connect-node';
import { clients } from '../config.js';

const catalogTransport = createConnectTransport({
	httpVersion: '2',
	baseUrl: clients.catalog,
	defaultTimeoutMs: 1500
});

const catalogClient: Client<typeof CatalogService> = createClient(CatalogService, catalogTransport);

export { catalogClient };
