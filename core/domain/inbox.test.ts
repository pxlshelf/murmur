import {describe, expect, it} from 'vitest';
import {inboxHref, parseInbox} from './inbox';

const ids = ['t1', 't2'];

describe('inbox address (REQ-040)', () => {
  it('defaults to the inbox view, all Topics, page 1', () => {
    expect(parseInbox({}, ids)).toEqual({topic: null, view: 'inbox', page: 1});
  });

  it('reads a known Topic, the FYI view and a page; anything odd falls back to the defaults', () => {
    expect(parseInbox({topic: 't2', view: 'fyi', page: '3'}, ids)).toEqual({topic: 't2', view: 'fyi', page: 3});
    expect(parseInbox({view: 'everything', page: '0'}, ids)).toEqual({topic: null, view: 'inbox', page: 1});
    expect(parseInbox({page: '2.5'}, ids)?.page).toBe(1);
    expect(parseInbox({page: ['4', '9']}, ids)?.page).toBe(4);
  });

  it('refuses a Topic that is not one of the live ones', () => {
    expect(parseInbox({topic: 'gone'}, ids)).toBeNull();
  });

  it('writes the address back, leaving defaults out', () => {
    expect(inboxHref({topic: null, view: 'inbox', page: 1})).toBe('/');
    expect(inboxHref({topic: 't1', view: 'fyi', page: 2})).toBe('/?topic=t1&view=fyi&page=2');
  });
});
