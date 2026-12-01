export const isAdminClient = () => false;
export const loadPublicSiteFlags = async () => null;
export const bindAdmin = () => {};
export async function adminRoute(shell) {
  return shell('<div class="route-page"><section class="service-card"><h1>Управление сайтом</h1><p>Администрирование доступно на прежнем сайте.</p><a class="button button-primary" href="https://kupuland.vercel.app/admin" rel="noopener noreferrer">Открыть панель ↗</a></section></div>');
}
