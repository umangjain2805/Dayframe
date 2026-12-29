import { useStore } from '../../storage/store';
import { useResolvedTheme } from '../../hooks/useTheme';
import { BACKGROUND_PRESETS } from '../../lib/theme';

/** Decorative page background (preset gradient or user photo). Never the dashboard UI itself. */
export function Background() {
  const { background } = useStore('settings');
  const image = useStore('bgImage');
  const theme = useResolvedTheme();

  if (background.type === 'image' && image) {
    return (
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${image})` }} />
        <div className="absolute inset-0 bg-app" style={{ opacity: background.dim }} />
      </div>
    );
  }
  const preset = background.type === 'preset' ? BACKGROUND_PRESETS[background.preset] : undefined;
  if (!preset) return null;
  return <div aria-hidden className="pointer-events-none fixed inset-0 -z-10" style={{ background: preset.css(theme) }} />;
}
