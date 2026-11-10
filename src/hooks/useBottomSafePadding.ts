import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {RFPercentage} from 'react-native-responsive-fontsize';

/** Breathing room kept between a CTA and the system nav bar / home indicator. */
const NAV_BAR_GAP = RFPercentage(1.2);

/**
 * Bottom padding for fixed footers / bottom-sheet action rows.
 *
 * WHY: targetSdk 35+ enforces edge-to-edge on Android 15+, so the app (and
 * Dialog-based <Modal>s) now draw UNDER the system navigation bar. Hardcoded
 * `Platform.OS === 'ios' ? x : y` paddings ignore that inset, which is why
 * CTAs were hidden behind the Samsung 3-button / gesture bar.
 *
 * Returns `max(minPadding, insets.bottom + gap)`:
 *  - Android < 15 / devices without an overlaid nav bar → inset 0 → minPadding
 *    (unchanged layout).
 *  - Android 15+ edge-to-edge (3-button ≈48dp, gesture ≈16–24dp) → clears it.
 *  - iOS → home indicator (34pt) + gap, close to the old RFPercentage(4).
 */
export const useBottomSafePadding = (minPadding: number = RFPercentage(2)) => {
  const {bottom} = useSafeAreaInsets();
  return {
    bottomInset: bottom,
    paddingBottom: Math.max(minPadding, bottom + NAV_BAR_GAP),
  };
};

export default useBottomSafePadding;
