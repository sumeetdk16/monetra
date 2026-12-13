// Meesho: read from its own "My Orders" page by the shared page reader.
// Unverified against a live account: check the first sync by eye.
import { pageReader } from './page-reader.js';

export const { inPage, normalize, options, pageOnly } = pageReader({ app: 'meesho', store: 'Meesho', category: 'Shopping' });
