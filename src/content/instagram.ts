/**
 * Dayframe content script for Instagram: the Reels limiter. Registered only after the user
 * grants Instagram access. Reels are detected by their URL (/reel/<code> or the Reels tab,
 * /reels/<code>), which Instagram updates as you scroll; Reels embedded in the home feed
 * don't have their own URL and therefore aren't counted.
 */
import { runLimiter } from './limiter';

runLimiter('instagram');
