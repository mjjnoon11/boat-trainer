// Exact critically damped response for a target held over this render step.
export function advanceSpring(state, target, dt, frequency) {
  const offset = state.value - target;
  const slope = state.velocity + frequency * offset;
  const decay = Math.exp(-frequency * dt);
  state.value = target + (offset + slope * dt) * decay;
  state.velocity = (state.velocity - frequency * slope * dt) * decay;
  return state.value;
}

export function makeEmissionBudget() {
  let fraction = 0;
  return {
    take(rate, dt) {
      fraction += rate * dt;
      const whole = Math.floor(fraction);
      fraction -= whole;
      return whole;
    },
    reset() { fraction = 0; },
  };
}
