const launcher = document.querySelector('#terminal-nav');
const primary = document.querySelector('.workbench-primary');
const dock = document.querySelector('.terminal-dock');
const locationBar = document.querySelector('#terminal-location');
const related = locationBar.querySelector('nav');
const linkByRoute = new Map(
  Array.from(launcher.querySelectorAll('[data-destination]'), link => [link.dataset.destination, link])
);
const sections = [
  {label:'Charts', home:'technicals', routes:['technicals']},
  {label:'Watchlist', home:'watch-quotes', routes:['watch-quotes']},
  {label:'Portfolio', home:'portfolio', routes:['portfolio']},
  {label:'Markets', home:'market-breadth', routes:['market-breadth','rotation','money-flow','derivatives']},
  {label:'Research', home:'conviction', routes:['conviction','fundamentals','compounders','strategy-backtest']},
];

function appendIcon(target, source) {
  const icon = source.querySelector('.nav-ic');
  if (icon) target.prepend(icon.cloneNode(true));
}

export function initWorkspaceUxShell() {
  for (const section of sections) {
    const link = document.createElement('a');
    link.href = '#' + section.home;
    link.dataset.workspaceSection = section.home;
    link.textContent = section.label;
    primary.append(link);
  }
  for (const link of dock.querySelectorAll('[data-destination]')) {
    const route = link.dataset.destination;
    appendIcon(link, linkByRoute.get(route));
    link.dataset.workspaceSection = route;
    delete link.dataset.destination;
  }
  dock.hidden = false;
}

let activeRoute;
export function updateWorkspaceShell(route) {
  if (activeRoute === route) return;
  activeRoute = route;
  const section = sections.find(item => item.routes.includes(route));

  for (const link of document.querySelectorAll('[data-workspace-section]')) {
    const active = link.dataset.workspaceSection === section?.home;
    if (active) link.setAttribute('aria-current', route === section.home ? 'page' : 'location');
    else link.removeAttribute('aria-current');
  }

  locationBar.hidden = !section || section.routes.length === 1;
  if (locationBar.hidden) return;

  locationBar.querySelector('[data-location-group]').textContent = section.label;
  locationBar.querySelector('[data-location-name]').textContent = '';
  const links = section.routes.map(key => {
    const source = linkByRoute.get(key);
    const link = document.createElement('a');
    link.href = source.getAttribute('href');
    link.textContent = source.querySelector('.nav-label').textContent;
    if (key === route) link.setAttribute('aria-current','page');
    return link;
  });
  related.replaceChildren(...links);
  related.hidden = false;
}
