/**
 * Dayframe content script for YouTube: the Shorts limiter. Only /shorts/ pages are
 * affected; regular videos and the rest of YouTube are never touched.
 */
import { runLimiter } from './limiter';

runLimiter('youtube', { navEvents: ['yt-navigate-start', 'yt-navigate-finish'] });
