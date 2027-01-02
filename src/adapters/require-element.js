/**
 * Finds what the page has to have, and says what is missing where it does not.
 *
 * @template {Element} T
 * @param {Pick<ParentNode, 'querySelector'>} page
 * @param {string} selector
 * @param {{ new (): T }} type
 * @returns {T}
 */
export function requireElement(page, selector, type) {
  const element = page.querySelector(selector);

  if (!(element instanceof type)) {
    throw new Error(`Paddle Noir could not start because ${selector} is missing from the page.`);
  }

  return element;
}
