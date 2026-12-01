// Editorial collections resolve against real metadata from catalog.json.
export const titles = [];
export const collections = [
  { slug: 'late-night', title: 'После полуночи', description: 'Неон, интрига и истории, которые не отпускают.', ids: [], genre: 'триллер', sort: 'rating' },
  { slug: 'one-evening', title: 'На один вечер', description: 'Законченное путешествие без лишних серий.', ids: [], genre: 'драма', sort: 'popular' },
  { slug: 'new-voices', title: 'Другие миры', description: 'Кино, которое расширяет границы воображения.', ids: [], genre: 'фантастика', sort: 'rating' },
];
export const KP_GENRES = ['драма', 'комедия', 'боевик', 'триллер', 'фантастика', 'ужасы', 'мелодрама', 'детектив', 'приключения', 'аниме', 'мультфильм', 'криминал'];
export const genresList = KP_GENRES;
const titleCache = new Map();
export function rememberTitle(title) { if (title?.id) titleCache.set(String(title.id), title); return title; }
export function rememberTitles(list = []) { list.forEach(rememberTitle); return list; }
export const getTitle = (id) => titleCache.get(String(id));
export const getCollection = (slug) => collections.find((c) => c.slug === slug);
