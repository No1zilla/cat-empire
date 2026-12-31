/** Окно «Игры»: билеты, выбор игры, рубашки карт. */
import { createShell, el, button, cardBack, loadSession } from './shell.js';
import { openKlondikeMenu } from './klondikeOnline.js';
import { sendCupScore } from '../../game/klondikeCup.js';
import { openDurakMenu } from './durakOnline.js';
import { vault } from '../../game/Vault.js';
import { publicAsset } from '../../utils/publicAsset.js';
import { CARD_BACKS, FREE_TICKETS_PER_DAY, PRIZES, TICKET_PACK } from '../../config/minigames.js';

const GAMES = [
  { id: 'k', title: 'Косынка', hint: `С людьми или одному — монеты за ${PRIZES.klondike.coinsMin} минут дохода`, art: 'icon_cards', open: openKlondikeMenu },
  { id: 'd', title: 'Дурак', hint: `С людьми или с ботом — монеты за ${PRIZES.durak.coinsMin} минут дохода`, art: 'cat_5', open: openDurakMenu }
];

function picture(art) {
  const img = el('img', 'mg-mark');
  img.src = publicAsset(`assets/v2/${art}.webp`);
  img.alt = '';
  return img;
}

export function openGames(game) {
  const shell = createShell(game);

  const home = () => {
    shell.screen('Игры', { home: true, cls: 'mg-lobby' });

    GAMES.forEach((item) => {
      const saved = loadSession(item.id);
      const running = saved && !saved.won;
      const tile = el('section', 'mg-tile');
      const text = el('div');
      text.append(el('h2', '', item.title), el('p', '', item.hint));
      tile.append(picture(item.art), text,
        button(running ? 'Дальше' : 'Играть · 🎟 1', 'mg-green', () => item.open(shell)));
      shell.body.append(tile);
    });

    const tickets = el('section', 'mg-tile');
    const info = el('div');
    info.append(el('h2', '', `Билеты: ${vault.ticketsLeft()}`),
      el('p', '', `${FREE_TICKETS_PER_DAY} бесплатных каждый день. Купленные не сгорают.`));
    tickets.append(picture('icon_ticket'), info,
      button(`+${TICKET_PACK.count} · 💎 ${TICKET_PACK.cost}`, 'mg-pink', () => {
        if (!shell.spend(TICKET_PACK.cost, 'tickets')) return;
        vault.addTickets(TICKET_PACK.count);
        home();
      }));
    shell.body.append(tickets, el('h3', '', 'Рубашки карт'));

    const backs = el('div', 'mg-backs');
    CARD_BACKS.forEach((back) => {
      const owned = vault.ownsBack(back.id);
      const chosen = vault.data.games.back === back.id;
      const item = el('div', 'mg-backitem');
      item.append(cardBack(back.id), el('small', '', back.title),
        button(chosen ? 'Выбрана' : owned ? 'Выбрать' : back.product ? 'В лавке' : `💎 ${back.cost}`, chosen ? 'mg-small' : owned ? 'mg-small mg-blue' : 'mg-small mg-pink', () => {
          if (chosen) return;
          if (!owned && back.product) {
            shell.close();
            game.showRubyShop('minigames', 'forever');
            return;
          }
          if (!owned && !shell.spend(back.cost, `back_${back.id}`)) return;
          vault.setBack(back.id);
          home();
        }));
      backs.append(item);
    });
    shell.body.append(backs);
  };

  shell.home = home;
  home();
  shell.track('minigames_opened');
  // Победы без связи доезжают до турнира, когда игрок снова открывает игры.
  sendCupScore();
  return shell;
}
