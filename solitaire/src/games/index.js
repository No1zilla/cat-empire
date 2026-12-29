import { klondike, klondike3 } from './klondike.js';
import { spider, spider2, spider4 } from './spider.js';
import { peaks } from './peaks.js';

/** Every playable variant by id; the id travels in links and to the server. */
export const GAMES = { k: klondike, k3: klondike3, s: spider, s2: spider2, s4: spider4, p: peaks };
