// Flipkart: read from its own "My orders" page by the shared page reader.
// Unverified against a live account: check the first sync by eye.
import { pageReader } from './page-reader.js';

export const { inPage, normalize, options, pageOnly } = pageReader({ app: 'flipkart', store: 'Flipkart', category: 'Shopping', groceries: 'minutes' });
