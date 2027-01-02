import type Phaser from 'phaser';

export function openPauseMenu(scene: Phaser.Scene, leaveLabel: string, leave: () => void): void {
  if (scene.sys.isPaused()) return;

  const dialog = document.createElement('dialog');
  dialog.className = 'pause-menu';
  dialog.setAttribute('aria-labelledby', 'pause-title');
  dialog.innerHTML = `
    <h2 id="pause-title">游戏暂停</h2>
    <button type="button" autofocus>继续游戏 <kbd>ESC</kbd></button>
    <button type="button" data-command="leave"></button>
  `;
  const resume = dialog.querySelector('button')!;
  const exit = dialog.querySelector<HTMLButtonElement>('[data-command="leave"]')!;
  exit.textContent = leaveLabel;

  const cleanup = () => {
    dialog.remove();
    scene.events.off('shutdown', cleanup);
  };
  dialog.addEventListener('close', () => {
    cleanup();
    scene.sys.resume();
  }, { once: true });
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('keyup', (event) => event.stopPropagation());
  resume.addEventListener('click', () => dialog.close());
  exit.addEventListener('click', () => {
    // Activate the scene briefly so its normal transition-out path can run.
    cleanup();
    scene.sys.resume();
    leave();
  });
  scene.events.once('shutdown', cleanup);

  scene.input.keyboard?.resetKeys();
  scene.sys.pause();
  document.body.append(dialog);
  dialog.showModal();
}
