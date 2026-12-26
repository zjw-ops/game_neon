import Phaser from 'phaser';
import {
  ACTION_LABEL,
  CONTROL_ACTIONS,
  DEFAULT_BINDING,
  bindingKey,
  keyLabel,
  loadBindings,
  saveBindings,
} from '@/config/controls.config';

export function openKeySettings(scene: Phaser.Scene): void {
  let draft = loadBindings();
  let selected: HTMLButtonElement | undefined;
  const dialog = document.createElement('dialog');
  dialog.className = 'key-settings';
  dialog.setAttribute('aria-labelledby', 'key-settings-title');
  dialog.innerHTML = `
    <h2 id="key-settings-title">键位设置</h2>
    <p>选择一个键位，再按下新键。按 Esc 取消选键。</p>
    <div class="key-settings-rows"></div>
    <p class="key-settings-status" role="status"></p>
    <footer>
      <button type="button" data-command="reset">恢复默认</button>
      <button type="button" data-command="cancel">取消</button>
      <button type="button" data-command="save">保存</button>
    </footer>
  `;

  const rows = dialog.querySelector<HTMLDivElement>('.key-settings-rows')!;
  const status = dialog.querySelector<HTMLParagraphElement>('.key-settings-status')!;
  const slots = CONTROL_ACTIONS.flatMap((action) => {
    const row = document.createElement('div');
    row.className = 'key-settings-row';
    const label = document.createElement('span');
    label.textContent = ACTION_LABEL[action];
    row.append(label);
    rows.append(row);
    return draft[action].map((_, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      row.append(button);
      button.addEventListener('click', () => {
        selected = button;
        status.textContent = `为「${ACTION_LABEL[action]}」按下新键`;
        renderKeys();
      });
      return { action, index, button };
    });
  });

  function renderKeys(): void {
    for (const { action, index, button } of slots) {
      const label = keyLabel(draft[action][index]);
      button.textContent = selected === button ? '请按键' : label;
      button.setAttribute('aria-label', `${ACTION_LABEL[action]}，键位 ${index + 1}，${button.textContent}`);
      button.setAttribute('aria-pressed', String(selected === button));
    }
  }

  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation();
    const slot = slots.find(({ button }) => button === selected);
    if (!slot) {
      if (event.repeat && event.key === 'Enter') event.preventDefault();
      return;
    }

    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'Escape') {
      status.textContent = '已取消选键';
    } else {
      const key = bindingKey(event);
      if (!key) {
        status.textContent = '请选择字母、数字、方向键、空格或 Tab。M 用于切换音效。';
        return;
      }
      const conflict = slots.find((entry) => entry !== slot && draft[entry.action][entry.index] === key);
      if (conflict) {
        status.textContent = `${keyLabel(key)} 已绑定「${ACTION_LABEL[conflict.action]}」，请选择其他按键。`;
        return;
      }
      draft[slot.action][slot.index] = key;
      status.textContent = `「${ACTION_LABEL[slot.action]}」已改为 ${keyLabel(key)}`;
    }
    selected = undefined;
    renderKeys();
  });

  dialog.addEventListener('keyup', (event) => event.stopPropagation());
  dialog.querySelector('[data-command="reset"]')!.addEventListener('click', () => {
    draft = structuredClone(DEFAULT_BINDING);
    selected = undefined;
    status.textContent = '已恢复默认键位，保存后生效。';
    renderKeys();
  });
  dialog.querySelector('[data-command="cancel"]')!.addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-command="save"]')!.addEventListener('click', () => {
    try {
      saveBindings(draft);
    } catch {
      status.textContent = '无法保存键位，请检查浏览器的存储设置。';
      return;
    }
    dialog.close();
  });
  const cleanup = () => {
    dialog.remove();
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  };
  dialog.addEventListener('close', cleanup, { once: true });
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);

  renderKeys();
  document.body.append(dialog);
  dialog.showModal();
}
