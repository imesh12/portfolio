# Finding (pre-existing, NOT caused by elasticity): held twist of about -8 rad when a drag starts from the card settled at -pi

Found while investigating R6 (recovery phase). Reproduced with a throw-away probe (not kept as a test, because it fails against the accepted behaviour):

1. Load, pull the card (900, 0) and release; the card settles on its back face with strap twist = -3.14 (rest = -3.14).
2. Grab again and hold a (800, -260) drag for 90 frames.

| Mode | Held twist (rad) | Card yaw | Max local twist | After release + settle |
| --- | --- | --- | --- | --- |
| `?elastic=0` (accepted TASK 002 rig) | **-8.16** | 118 deg | 0.128 | -3.14 |
| `preset=medium` (elastic) | -3.19 (not triggered in this run) | -162 deg | 0.050 | -3.14 |
In an earlier 3-pose sequence the *elastic* build did hit it (-8.14 at yaw 118 deg), so it is intermittent and path dependent, in both modes.

Reading: starting from twist = -pi (back face, negative side) the drag-yaw goal (yaw0 + dx * gain, clamped to +-1.1 pi, yaw0 taken from atan2 in (-pi, pi]) can make the held card turn the long way round, i.e. about 1.3 turns of real strap twist while held. It is bounded (local twist 0.128 < 0.25) and the strap returns to a bounded half twist after release, so the owner-accepted behaviours hold, but a held pose with more than half a turn is possible. Not fixed in TASK 002B (unrelated to elasticity, out of scope). Candidate fix for a later task: derive the goal yaw from the unwrapped torsion twist instead of atan2 of the quaternion.
Same starting condition from +pi (keyboard flip) gives -1.88 then -3.14 in both modes (identical).
