/**
 * Carbon Pro Workshop hardware primitives - mirrored from the Vision Studio-X
 * website (src/components/hardware). Each primitive must drive real state, never
 * pure decoration. See DESIGN.md section Component Vocabulary.
 */
export { Led } from './Led';
export { MonoLabel } from './MonoLabel';
export {
  LED_VARS,
  CAP_VARS,
  resolveHardwareColor,
  type LedColor,
  type CapabilityColor,
} from './tokens';
