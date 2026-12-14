// Изолированный процессор Web Audio. Буфер выхода оставляем нулевым,
// чтобы пользователь не слышал себя из динамика.
class Microphone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.run = true;
    this.frame = new Float32Array(Math.round(sampleRate / 50));
    this.used = 0;
    this.port.onmessage = () => {
      this.run = false;
    };
  }

  process(inputs) {
    if (!this.run) return false;
    const channel = inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.frame[this.used++] = channel[i];
      if (this.used === this.frame.length) {
        this.port.postMessage(this.frame);
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor('korean-microphone', Microphone);
