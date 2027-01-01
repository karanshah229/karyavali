import { Platform } from 'react-native';

/** Room around a photo that is being edited, so that a corner at its edge can still be taken hold of. */
export const MARGIN = 24;
/**
 * At the sides phones need more: Android keeps the outer 30 dp (40 at most) for its "swipe to go
 * back", and a drag inwards from there would close the editor.
 */
export const SIDE_MARGIN = Platform.OS === 'web' ? MARGIN : 48;
/** Half of the 48 dp square around a corner that takes hold of it. */
export const REACH = 24;
