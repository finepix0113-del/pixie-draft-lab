export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'class') node.className = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value != null && value !== false) node.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) if (child != null && child !== false) {
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}
export const txt = (value, cls='muted') => el('p',{class:cls},value);
export const btn = (label, action, cls='') => el('button',{type:'button',class:cls,onclick:action},label);
export const link = (label, href, cls='button') => el('a',{href,class:cls},label);
export const panel = (title, ...body) => el('section',{class:'panel'},title && el('h2',{},title),body);
export const row = (...body) => el('div',{class:'row'},body);
export const grid = (...body) => el('div',{class:'grid'},body);
export const heading = (title, subtitle) => el('header',{class:'section-head'},el('h1',{},title),subtitle && txt(subtitle));
export const field = (label, input, cls='') => el('label',{class:cls},label,input);
export const option = (label, value, selected) => el('option',{value,selected:value===selected},label);
export const image = (src, cls='portrait') => el('img',{src,alt:'',class:cls,loading:'lazy',onerror(event) {
  event.currentTarget.replaceWith(el('span',{class:cls,'aria-hidden':'true'},'◇'));
}});
export function stripMarkup(value = '') {
  const doc = new DOMParser().parseFromString(value.replace(/<br\s*\/?\s*>/gi,'\n'), 'text/html');
  return doc.body.textContent;
}
