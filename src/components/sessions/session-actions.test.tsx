import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditSessionLink, LaunchSessionButton } from './session-actions';

// Permission sets per role, as the pages derive them from `sessions:write` / `sessions:launch`.
const ROLES = {
  analyst: { canEdit: false, canLaunch: false },
  editor: { canEdit: true, canLaunch: false },
  admin: { canEdit: true, canLaunch: true },
};

function row({ canEdit, canLaunch }: { canEdit: boolean; canLaunch: boolean }) {
  return renderToStaticMarkup(
    <div>
      <EditSessionLink canEdit={canEdit} href="/sessions/create/s1/describe">
        Edit
      </EditSessionLink>
      <LaunchSessionButton canLaunch={canLaunch}>Launch</LaunchSessionButton>
    </div>,
  );
}

describe('session Launch / Edit visibility', () => {
  it('analyst sees neither Launch nor Edit', () => {
    const html = row(ROLES.analyst);
    expect(html).not.toContain('Edit');
    expect(html).not.toContain('Launch');
    expect(html).toBe('<div></div>');
  });

  it('sessions:write without sessions:launch sees Edit only', () => {
    const html = row(ROLES.editor);
    expect(html).toContain('Edit');
    expect(html).toContain('href="/sessions/create/s1/describe"');
    expect(html).not.toContain('Launch');
  });

  it('admin sees both', () => {
    const html = row(ROLES.admin);
    expect(html).toContain('Edit');
    expect(html).toContain('Launch');
  });

  it('passes button props through when visible', () => {
    const html = renderToStaticMarkup(
      <LaunchSessionButton canLaunch disabled className="x">
        Launch
      </LaunchSessionButton>,
    );
    expect(html).toContain('disabled');
    expect(html).toContain('class="x"');
  });
});
