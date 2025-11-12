Vertical Jumper — v1 (wider platforms + Start + Countdown + mid-screen start + guaranteed vertical reach)

Updates
-------
- Player now **starts resting on a platform mid-screen** before you press Start.
- Vertical gap is clamped using jump physics so **every jump is achievable** (gap ≤ ~110px).
- Horizontal spacing still constrained so lateral jumps are always reasonable.
- Failure remains **only** when touching the bottom.

Controls
--------
←/→ (A/D) to move • Space (W/↑) to jump • R to restart


Zero-Tolerance Collisions
-------------------------
- Landing uses sweep + clamp and a safety snap to prevent any sinking or spongy overlap.
