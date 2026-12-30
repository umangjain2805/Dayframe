import { useStore } from '../../storage/store';
import { useResolvedTheme } from '../../hooks/useTheme';
import { BACKGROUND_PRESETS } from '../../lib/theme';

/** Decorative page background (preset gradient or user photo). Never the dashboard UI itself. */
export function Background() {
  const { background, appearance } = useStore('settings');
  const image = useStore('bgImage');
  const theme = useResolvedTheme();

  if (background.type === 'image' && image) {
    const blur = appearance.blur;
    return (
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: `url(${image})`,
            filter: `blur(${blur}px) brightness(${appearance.brightness})`,
            // Scale up slightly when blurred so the soft edges stay off-screen.
            transform: blur > 0 ? `scale(${1 + Math.min(0.15, blur / 120)})` : undefined,
          }}
        />
        <div className="absolute inset-0 bg-app" style={{ opacity: background.dim }} />
      </div>
    );
  }
  const preset = background.type === 'preset' ? BACKGROUND_PRESETS[background.preset] : undefined;
  if (!preset) return null;
  return <div aria-hidden className="pointer-events-none fixed inset-0 -z-10" style={{ background: preset.css(theme.light) }} />;
}
