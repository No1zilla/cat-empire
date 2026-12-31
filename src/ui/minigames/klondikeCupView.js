/** Турнир косынки: полоска над столом и экран с таблицей и призами. */
import { el, button, catArt } from './shell.js';
import { socialApi } from '../../api/social.js';
import { vault } from '../../game/Vault.js';
import { sendCupScore } from '../../game/klondikeCup.js';
import { weekEndsIn } from '../../config/week.js';
import { winBonus, SPEED_BONUS, WIN_POINTS, PRIZE_LADDER, MIN_POINTS_FOR_REWARD } from '../../config/klondikeCup.js';
import { TICKET_PACK } from '../../config/minigames.js';
import { publicAsset } from '../../utils/publicAsset.js';
import { UIUtils } from '../../utils/UIUtils.js';

function picture(src, cls) {
  const img = el('img', cls);
  img.src = src;
  img.alt = '';
  img.draggable = false;
  return img;
}

const art = (name, cls) => picture(publicAsset(`assets/v2/${name}.webp`), cls);
const number = (n) => Math.trunc(n).toLocaleString('ru-RU');

const clock = (ms) => {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

function timeLeft() {
  const hours = Math.max(1, Math.ceil(weekEndsIn() / 3600000));
  return hours >= 24 ? `${Math.floor(hours / 24)} дн. ${hours % 24} ч` : `${hours} ч`;
}

let ticking = null;

/** Полоска над столом: сколько набрано и сколько стоит победа прямо сейчас. */
export function cupBar(session, open) {
  const bar = el('div', 'mg-cupbar');
  const hint = el('small');
  const text = el('div');
  text.append(el('b', '', `Турнир недели: ${number(vault.klondikeScore().score)}`), hint);
  bar.append(art('icon_trophy', 'mg-cupicon'), text, button('Топ ›', 'mg-cupgo', () => {}));
  // Нажать можно всю полоску: касание кнопки доходит сюда же.
  bar.addEventListener('click', open);

  const update = () => {
    if (session.won) {
      hint.textContent = 'Расклад собран!';
      return false;
    }
    const { points, left } = winBonus(Date.now() - (session.startedAt || 0));
    hint.textContent = left ? `Победа сейчас +${points} · ещё ${clock(left)}` : `Победа сейчас +${points}`;
    return left > 0;
  };
  clearInterval(ticking);
  if (update()) {
    ticking = setInterval(() => { if (!bar.isConnected || !update()) clearInterval(ticking); }, 1000);
  }
  return bar;
}

function rules() {
  const box = el('div', 'mg-cuprules');
  [...SPEED_BONUS.map(([minutes, bonus]) => [`до ${minutes} мин`, WIN_POINTS + bonus]), ['дольше', WIN_POINTS]]
    .forEach(([when, points]) => {
      const chip = el('div');
      chip.append(el('small', '', when), el('b', '', `+${points}`));
      box.append(chip);
    });
  return box;
}

function prizes() {
  const box = el('div', 'mg-cupprizes');
  const icons = ['icon_rubies5', 'icon_rubies3', 'icon_rubies2', 'icon_rubies1'];
  let from = 1;
  PRIZE_LADDER.forEach(([to, rubies], i) => {
    const card = el('div');
    card.append(el('small', '', from === to ? `${to} место` : `${from}–${to}`), art(icons[i]), el('b', '', `${rubies} 💎`));
    box.append(card);
    from = to + 1;
  });
  return box;
}

function line(rank, name, points, avatar, me) {
  const row = el('div', `mg-cuprow${me ? ' me' : ''}`);
  const face = picture(avatar || catArt((rank % 9) + 1), 'mg-cupface');
  face.onerror = () => { face.onerror = null; face.src = catArt((rank % 9) + 1); };
  row.append(el('i', `mg-cuprank r${rank}`, String(rank)), face, el('span', '', name), el('b', '', number(points)));
  return row;
}

/**
 * @param {{running: boolean, back: () => void, play: () => void}} nav
 *   back — вернуться к столу, play — раздать новый расклад за билет.
 */
export function openKlondikeCup(shell, nav) {
  shell.screen('Турнир', { cls: 'mg-cup', up: nav.back });

  const total = el('b', '', number(vault.klondikeScore().score));
  const place = el('span', '', `До конца: ${timeLeft()}`);
  const hero = el('section', 'mg-cuphero');
  const mine = el('div');
  mine.append(el('small', '', 'Твои очки за неделю'), total, place);
  hero.append(art('icon_trophy', 'mg-cupicon'), mine);

  const board = el('div', 'mg-cupboard');

  const foot = el('div', 'mg-cupfoot');
  foot.append(
    button(nav.running ? 'Продолжить расклад' : 'Новый расклад · 🎟 1', 'mg-green', () => (nav.running ? nav.back() : nav.play())),
    button(`+${TICKET_PACK.count} 🎟 · 💎 ${TICKET_PACK.cost}`, 'mg-pink', () => {
      if (!shell.spend(TICKET_PACK.cost, 'tickets')) return;
      vault.addTickets(TICKET_PACK.count);
      shell.refreshWallet();
      shell.toast(`Билетов добавлено: ${TICKET_PACK.count}`);
    })
  );

  shell.body.append(
    hero,
    el('p', 'mg-cupnote', 'Собирай расклады: чем быстрее, тем больше очков.'),
    rules(),
    board,
    el('h3', '', 'Призы недели'),
    prizes(),
    el('p', 'mg-cupnote', `Нужно от ${MIN_POINTS_FOR_REWARD} очков. Приз забирают на следующей неделе.`),
    foot
  );

  const claim = (lastWeek) => {
    const card = el('section', 'mg-cupclaim');
    const text = el('div');
    text.append(el('b', '', 'Прошлая неделя'), el('small', '', `${lastWeek.rank}-е место · приз ${lastWeek.reward} 💎`));
    const take = button('Забрать', 'mg-green', async () => {
      take.disabled = true;
      const res = await socialApi.cupClaim();
      if (res?.ok) {
        shell.addGems(res.reward);
        shell.toast(`+${UIUtils.formatRubies(res.reward)}`);
        shell.track('klondike_cup_reward', { rank: res.rank, rubies: res.reward });
      } else shell.toast(res ? 'Приз уже забран' : 'Нет связи с сервером');
      load();
    });
    card.append(art('icon_chest', 'mg-cupicon'), text, take);
    return card;
  };

  const offline = () => {
    const card = el('section', 'mg-cupoff');
    const cats = el('div');
    [2, 1, 3].forEach((level) => cats.append(picture(catArt(level))));
    card.append(cats, el('b', '', 'Нет связи с сервером'),
      el('p', '', 'Таблицу сейчас не показать. Очки сохранены здесь и уйдут, когда связь вернётся, — до конца недели.'),
      button('Повторить', 'mg-blue', () => load()));
    return card;
  };

  async function load() {
    board.replaceChildren(el('p', 'mg-cupnote', 'Зовём картёжников…'));
    await sendCupScore();
    const data = await socialApi.cupState();
    if (!data?.top) {
      board.replaceChildren(offline());
      return;
    }
    const { rank } = data.me;
    // Победы с другого устройства: без этого новые очки здесь не обгоняли бы счёт на сервере.
    const week = vault.klondikeScore();
    if (data.week === week.id && data.me.score > week.score) vault.addKlondikeScore(data.me.score - week.score);
    total.textContent = number(vault.klondikeScore().score);
    place.textContent = `${rank ? `Место: ${rank}` : 'Пока без места'} · до конца ${timeLeft()}`;
    const rows = data.top.map((p) => line(p.rank, p.me ? 'Ты' : p.name, p.score, p.avatar, p.me));
    if (rank > data.top.length) rows.push(el('p', 'mg-cupgap', '•••'), line(rank, 'Ты', data.me.score, '', true));
    if (!rows.length) rows.push(el('p', 'mg-cupnote', 'Пока никого. Собери расклад — и ты первый.'));
    // Накопленное без связи сервер принимает порциями — не выдаём это за потерю.
    if (data.me.score < week.score) rows.push(el('p', 'mg-cupnote', 'Часть очков ещё в пути — таблица догонит за несколько минут.'));
    board.replaceChildren(...(data.lastWeek ? [claim(data.lastWeek)] : []), el('h3', '', 'Таблица недели'), ...rows);
  }

  shell.track('klondike_cup_opened');
  load();
}
