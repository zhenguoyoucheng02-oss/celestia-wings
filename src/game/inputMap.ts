export type ControlScheme = 'pc' | 'ps5' | 'touch';

export interface UnifiedInputState {
  moveX: number; // -1 (left) to +1 (right)
  moveY: number; // -1 (back) to +1 (forward)
  lookX: number; // camera yaw delta / rate
  lookY: number; // camera pitch delta / rate
  jumpHeld: boolean;
  jumpPressed: boolean;
  descendHeld: boolean;
  dashPressed: boolean;
  glideHeld: boolean;
  interactPressed: boolean;
  abilityPressed: [boolean, boolean, boolean];
  openGrimoirePressed: boolean;
  activeScheme: ControlScheme;
  gamepadName: string | null;
}

export interface ControlHints {
  scheme: ControlScheme;
  move: string;
  fly: string;
  dash: string;
  ability1: string;
  ability2: string;
  ability3: string;
  interact: string;
  grimoire: string;
}

export function getControlHints(scheme: ControlScheme): ControlHints {
  if (scheme === 'ps5') {
    return {
      scheme: 'ps5',
      move: 'Lスティック',
      fly: '× 長押しで飛翔',
      dash: '○ / R2',
      ability1: '□',
      ability2: '△',
      ability3: 'R1',
      interact: 'L1 / ○',
      grimoire: 'Options',
    };
  }
  if (scheme === 'touch') {
    return {
      scheme: 'touch',
      move: '左スティック',
      fly: '飛翔ボタン長押し',
      dash: '疾走',
      ability1: '能力1',
      ability2: '能力2',
      ability3: '能力3',
      interact: '会話',
      grimoire: '能力図鑑',
    };
  }
  return {
    scheme: 'pc',
    move: 'WASD / 矢印',
    fly: 'Space（長押し飛翔）',
    dash: 'Shift',
    ability1: '1',
    ability2: '2 / Q',
    ability3: '3 / E',
    interact: 'F',
    grimoire: 'Tab / M',
  };
}

/**
 * Standard W3C Gamepad API mapping (PS5 DualSense / DualShock / Xbox compatible):
 * 0: Cross (×)    1: Circle (○)   2: Square (□)   3: Triangle (△)
 * 4: L1           5: R1           6: L2           7: R2
 * 8: Share        9: Options
 * Axes: 0=LX, 1=LY, 2=RX, 3=RY
 */
export function applyDeadzone(value: number, deadzone = 0.16): number {
  if (Math.abs(value) < deadzone) return 0;
  const sign = Math.sign(value);
  return sign * ((Math.abs(value) - deadzone) / (1 - deadzone));
}

export function pollGamepad(prevButtons: boolean[]): {
  connected: boolean;
  name: string | null;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  descendHeld: boolean;
  dashPressed: boolean;
  glideHeld: boolean;
  interactPressed: boolean;
  abilityPressed: [boolean, boolean, boolean];
  openGrimoirePressed: boolean;
  openMapPressed: boolean;
  nextButtons: boolean[];
} {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) {
    return {
      connected: false,
      name: null,
      moveX: 0,
      moveY: 0,
      lookX: 0,
      lookY: 0,
      jumpHeld: false,
      jumpPressed: false,
      descendHeld: false,
      dashPressed: false,
      glideHeld: false,
      interactPressed: false,
      abilityPressed: [false, false, false],
      openGrimoirePressed: false,
      openMapPressed: false,
      nextButtons: prevButtons,
    };
  }

  const pads = navigator.getGamepads();
  let pad: Gamepad | null = null;
  for (const candidate of pads) {
    if (candidate && candidate.connected) {
      pad = candidate;
      break;
    }
  }

  if (!pad) {
    return {
      connected: false,
      name: null,
      moveX: 0,
      moveY: 0,
      lookX: 0,
      lookY: 0,
      jumpHeld: false,
      jumpPressed: false,
      descendHeld: false,
      dashPressed: false,
      glideHeld: false,
      interactPressed: false,
      abilityPressed: [false, false, false],
      openGrimoirePressed: false,
      openMapPressed: false,
      nextButtons: [],
    };
  }

  const currentButtons = pad.buttons.map((b) => b.pressed || b.value > 0.5);
  const justPressed = (index: number) =>
    Boolean(currentButtons[index]) && !Boolean(prevButtons[index]);

  const lx = applyDeadzone(pad.axes[0] ?? 0);
  const ly = applyDeadzone(-(pad.axes[1] ?? 0));
  const rx = applyDeadzone(pad.axes[2] ?? 0);
  const ry = applyDeadzone(pad.axes[3] ?? 0);

  return {
    connected: true,
    name: pad.id || 'DualSense Controller',
    moveX: lx,
    moveY: ly,
    lookX: rx,
    lookY: ry,
    jumpHeld: Boolean(currentButtons[0]),
    jumpPressed: justPressed(0),
    descendHeld: Boolean(currentButtons[6]),
    dashPressed: justPressed(1) || justPressed(7),
    glideHeld: Boolean(currentButtons[7]) || Boolean(currentButtons[0]),
    interactPressed: justPressed(4) || justPressed(1),
    abilityPressed: [justPressed(2), justPressed(3), justPressed(5)],
    openGrimoirePressed: justPressed(9),
    openMapPressed: justPressed(8),
    nextButtons: currentButtons,
  };
}
