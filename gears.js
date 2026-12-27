// Sequential virtual drivetrain. Match a compact 34/50 with an 11–34 cassette
// at both ends, without the overlapping ratios or jumps between chainrings.
export const GEARS = 24, NEUTRAL = 15;
const reference = 2.5, circumference = 2.105; // 50×20 physical gear, 700c wheel in metres
export const ROLLING = 0.004, DRAG = 0.5 * 1.2 * 0.32;

// Almost constant percentage steps on either side of the unmodified trainer gear.
export function gearRatio(gear) {
  return gear <= NEUTRAL
    ? reference ** ((gear - 1) / (NEUTRAL - 1))
    : reference * ((50 / 11) / reference) ** ((gear - NEUTRAL) / (GEARS - NEUTRAL));
}

// Translate the crank torque of the selected gear into a grade command. Trainers
// already simulate rolling resistance and drag at the physical wheel speed; only
// send the difference. This changes pedal load, never the game's speed or watts.
export function trainerGrade(hill, gear, cadence, mass) {
  const ratio = gearRatio(gear), scale = ratio / reference;
  const rpm = Math.max(0, Math.min(120, cadence ?? 80));
  const wheelSpeed = rpm * circumference * reference / 60;
  // Express horizontal forces in equivalent gradient percentage points.
  const drag = 100 * DRAG * wheelSpeed ** 2 / (mass * 9.81);
  const virtualDrag = drag * scale ** 2;
  const load = hill + 100 * ROLLING + virtualDrag;
  // Below zero the freehub coasts: don't amplify downhill assistance with a taller gear.
  const grade = hill + (virtualDrag - drag) + (scale - 1) * Math.max(0, load);
  return Math.max(-20, Math.min(20, grade));
}
