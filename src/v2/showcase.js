const premieres = new Map([
  ['258687', 'Пока Земля становится непригодной для жизни, пилот Купер отправляется сквозь червоточину на поиски нового дома для человечества.'],
  ['276598', 'Днём он выполняет трюки в кино, ночью уводит машины от погони. Однажды водитель соглашается помочь соседке и нарушает собственные правила.'],
  ['4664634', 'Физик Роберт Оппенгеймер возглавляет секретную лабораторию в Лос-Аламосе. После первого испытания ему приходится отвечать за последствия своего открытия.'],
  ['839458', 'Джоэлу поручают вывести четырнадцатилетнюю Элли из карантинной зоны. Короткая вылазка превращается в путешествие через всю Америку.'],
  ['251733', 'Бывший морпех Джейк Салли получает новое тело и отправляется на Пандору. Чем ближе он узнаёт народ на’ви, тем труднее ему выполнить приказ.'],
]);
const highlights = ['409424', '4664634', '716587', '589290', '4374', '915196',
  '447301', '1143242', '1219177', '839458', '251733', '1108577'];

export function localArt(id, kind) {
  const key = String(id);
  const exists = kind === 'scene' ? premieres.has(key) : highlights.includes(key);
  return exists ? `art/${kind}-${key}.webp` : '';
}

export function selectShowcase(items) {
  const titles = new Map(items.filter(item => item?.id).map(item => [String(item.id), item]));
  const pick = ids => ids.map(id => titles.get(id)).filter(Boolean);
  const featured = pick([...premieres.keys()]);
  const popular = pick(highlights);
  for (const title of titles.values()) {
    if (featured.length < 5 && title.backdrop && !featured.includes(title)) featured.push(title);
    if (popular.length < 12 && title.poster && !popular.includes(title)) popular.push(title);
    if (featured.length === 5 && popular.length === 12) break;
  }
  return { featured, popular };
}

export function bindShowcase(root) {
  if (!root) return;
  const slides = [...root.querySelectorAll('[data-hero-slide]')];
  const choices = [...root.querySelectorAll('[data-hero-to]')];
  if (slides.length < 2) return;
  let current = 0;
  function select(next) {
    current = (next + slides.length) % slides.length;
    slides.forEach((slide, index) => {
      slide.inert = index !== current;
      slide.classList.toggle('is-active', index === current);
      choices[index].setAttribute('aria-pressed', String(index === current));
    });
  }
  root.querySelectorAll('[data-hero-nav]').forEach(button => {
    button.addEventListener('click', () => select(current + Number(button.dataset.heroNav)));
  });
  choices.forEach((button, index) => button.addEventListener('click', () => select(index)));
  root.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    select(current + (event.key === 'ArrowRight' ? 1 : -1));
    choices[current].focus({ preventScroll: true });
  });
  let start;
  root.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  root.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.5)) select(current + (dx < 0 ? 1 : -1));
  }, { passive: true });
}

export function bindShelves(root) {
  for (const section of root.querySelectorAll('[data-shelf]')) {
    const rail = section.querySelector('.poster-rail');
    const [back, next] = section.querySelectorAll('[data-scroll]');
    const update = () => {
      back.disabled = rail.scrollLeft < 2;
      next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
      back.parentElement.hidden = rail.scrollWidth <= rail.clientWidth + 2;
    };
    for (const button of [back, next]) {
      button.addEventListener('click', () => {
        const step = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
        const count = Math.max(1, Math.round(rail.clientWidth / step));
        rail.scrollBy({ left: Number(button.dataset.scroll) * count * step });
      });
    }
    rail.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(rail);
    update();
  }
}

export const tagline = id => premieres.get(String(id));
