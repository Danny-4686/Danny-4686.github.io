export class FlightFeel {
  constructor() {
    this.bank = 0;
    this.impulse = 0;
    this.previousVitality = null;
    this.shakeX = 0;
    this.shakeY = 0;
    this.fov = 64;
    this.intensity = 1;
  }
  kick(amount) {
    this.impulse = Math.min(1, this.impulse + amount);
  }
  update({ speed, boost, yaw = 0, strafe = 0, vitality, dt, time }) {
    if (
      this.previousVitality !== null &&
      vitality < this.previousVitality - 0.1
    )
      this.kick(0.6);
    this.previousVitality = vitality;
    const smoothing = 1 - Math.exp(-dt * 5);
    this.bank +=
      ((yaw * 0.12 - strafe * 0.1) * this.intensity - this.bank) * smoothing;
    this.fov +=
      (64 +
        this.intensity * (Math.min(1, speed / 140) * 11 + (boost ? 4 : 0)) -
        this.fov) *
      smoothing;
    this.impulse *= Math.exp(-dt * 9);
    const amplitude =
      this.intensity *
      (this.impulse * 0.28 + (boost && speed > 10 ? 0.045 : 0));
    this.shakeX = Math.sin(time * 91) * amplitude;
    this.shakeY = Math.cos(time * 77) * amplitude * 0.7;
  }
}
