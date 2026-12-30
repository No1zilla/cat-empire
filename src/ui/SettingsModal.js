import { CONFIG } from '../config.js';
import { UIUtils } from '../utils/UIUtils.js';
import { PlatformService } from '../services/PlatformService.js';
import { getPlatform } from '../platform/index.js';
import { storageService } from '../services/StorageService.js';
import { soundManager } from '../audio/SoundManager.js';
import { Panel, button, card, label, centered, UI, CONTENT_W } from './kit.js';

/** Окно настроек. */
export class SettingsModal extends Panel {
  constructor(app, onClose) {
    super(app, { title: 'НАСТРОЙКИ', height: 388, onClose });
    this._confirmReset = false;
    this.refresh();
  }

  _say(res, done, cancelled, insideOnly, failed) {
    let text = failed;
    if (res && res.success && !res.simulated) text = done;
    else if (res && res.reason === 'user_cancelled') text = cancelled;
    else if (res && res.simulated) text = insideOnly;
    UIUtils.showToast(this.app.stage, text);
  }

  draw(content) {
    const line = (y, title, node) => {
      const bg = card(CONTENT_W, 56);
      bg.position.set(0, y);
      const text = label(title, { size: 16 });
      text.position.set(16, y + 28 - text.height / 2 - 1);
      content.addChild(bg, text, node);
    };

    const sound = localStorage.getItem('cat_empire_sound_muted') !== '1';
    line(4, 'Звук', button(CONTENT_W - 118, 12, 108, 38, sound ? 'Включён' : 'Выключен', sound ? UI.green : UI.grey, () => {
      soundManager.setEnabled(!sound);
      this.refresh();
    }, { size: 14 }));

    const saved = label(PlatformService.isVK() ? 'в облаке ВКонтакте' : 'на этом устройстве', { size: 14, fill: UI.income });
    saved.anchor.set(1, 0.5);
    saved.position.set(CONTENT_W - 16, 68 + 27);
    line(68, 'Игра сохраняется', saved);

    const platform = getPlatform();
    const half = (CONTENT_W - 8) / 2;
    content.addChild(button(0, 136, half, 48, 'Поделиться', UI.blue, async () => {
      this._say(await platform.share(), 'Ссылка отправлена', 'Отменено', 'Поделиться можно внутри VK', 'Не удалось поделиться');
    }));
    content.addChild(button(half + 8, 136, half, 48, 'На стену', UI.blue, async () => {
      this._say(await platform.sharePost('Моя Империя Котиков растёт. Заходи поиграть.'),
        'Пост на стене', 'Пост отменён', 'Стена открывается внутри VK', 'Не удалось открыть стену');
    }));

    // Сброс стирает всё, поэтому только со второго нажатия.
    if (this._confirmReset) {
      centered(content, label('Все котики и монеты пропадут. Точно?', { size: 14, fill: UI.gold }), 198);
      content.addChild(button(0, 224, half, 44, 'Стереть', UI.pink, async () => {
        UIUtils.showToast(this.app.stage, 'Начинаем заново…');
        await storageService.clearAllProgress();
        window.location.reload();
      }));
      content.addChild(button(half + 8, 224, half, 44, 'Оставить', UI.green, () => {
        this._confirmReset = false;
        this.refresh();
      }));
    } else {
      content.addChild(button(60, 212, CONTENT_W - 120, 42, 'Начать игру заново', UI.grey, () => {
        this._confirmReset = true;
        this.refresh();
      }, { size: 14 }));
    }
    centered(content, label(`Империя Котиков ${CONFIG.VERSION}`, { size: 12, fill: UI.dim }), 288);
  }
}
