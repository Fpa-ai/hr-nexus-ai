import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTACT_GENDERS, type Contact } from '@pulsefeedback/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import {
  PROFILE_FIELDS,
  contactFieldErrors,
  contactFormValues,
  contactPayload,
  profileFieldRequired,
  validateContactForm,
  type ContactFormValues,
  type ContactInput,
} from './contact-form';

const saved = (o: Partial<Contact> = {}): Contact => ({
  id: 'c1',
  orgId: 'org-a',
  name: 'Asha Rao',
  email: 'asha@x.io',
  department: null,
  designation: 'Engineer',
  timezone: 'Asia/Kolkata',
  city: 'Pune',
  country: 'India',
  gender: 'female',
  dateOfBirth: null,
  preferredLanguage: null,
  groupIds: [],
  contactType: 'employee',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...o,
});

/** A contact created before the profile fields existed, or imported without them. */
const legacy = () =>
  saved({ designation: null, timezone: null, city: null, country: null, gender: null });

const filled = (o: Partial<ContactFormValues['profile']> = {}): ContactFormValues => ({
  ...contactFormValues(),
  name: 'Ravi Kumar',
  email: 'ravi@x.io',
  profile: {
    designation: 'Product Manager',
    timezone: 'Europe/London',
    city: 'London',
    country: 'United Kingdom',
    gender: 'male',
    ...o,
  },
});

/** Sets values the way typing into the form would. */
const edit = (values: ContactFormValues, profile: Partial<ContactFormValues['profile']>) => ({
  ...values,
  profile: { ...values.profile, ...profile },
});

describe('contactFormValues', () => {
  it('starts blank for Add', () => {
    expect(contactFormValues().profile).toEqual({
      designation: '',
      timezone: '',
      city: '',
      country: '',
      gender: '',
    });
  });

  it('fills all five profile fields from the saved contact for Edit', () => {
    expect(contactFormValues(saved()).profile).toEqual({
      designation: 'Engineer',
      timezone: 'Asia/Kolkata',
      city: 'Pune',
      country: 'India',
      gender: 'female',
    });
  });

  it('shows missing values on older contacts as blank', () => {
    const old = { ...legacy() } as Partial<Contact>;
    delete old.designation;
    expect(contactFormValues(old as Contact).profile.designation).toBe('');
    expect(contactFormValues(legacy()).profile.gender).toBe('');
  });
});

describe('validateContactForm', () => {
  it('requires all five profile fields when adding', () => {
    const errors = validateContactForm(contactFormValues());
    for (const field of PROFILE_FIELDS) expect(errors[field]).toMatch(/is required\.$/);
  });

  it('treats whitespace as empty', () => {
    expect(validateContactForm(filled({ city: '   ' })).city).toBe('City is required.');
  });

  it('accepts a complete new contact', () => {
    expect(validateContactForm(filled())).toEqual({});
  });

  it('lets a still-pending field stay blank when editing an older contact', () => {
    const c = legacy();
    expect(PROFILE_FIELDS.some((f) => profileFieldRequired(f, c))).toBe(false);
    expect(validateContactForm(contactFormValues(c), c)).toEqual({});
  });

  it('never lets a saved value be cleared', () => {
    const c = saved();
    expect(validateContactForm(edit(contactFormValues(c), { country: '' }), c)).toEqual({
      country: 'Country is required.',
    });
  });

  it('rejects a timezone that is not an IANA identifier, but keeps an unchanged saved one', () => {
    expect(validateContactForm(filled({ timezone: 'IST' })).timezone).toBe(
      'Choose a timezone from the list.',
    );
    const c = saved({ timezone: 'IST' });
    expect(validateContactForm(contactFormValues(c), c)).toEqual({});
  });
});

describe('contactPayload', () => {
  it('POSTs all five fields, trimmed, with the backend field names', () => {
    const body = contactPayload(
      filled({ designation: '  Product Manager ', city: ' London ', country: 'United Kingdom ' }),
    );
    expect(body).toMatchObject({
      designation: 'Product Manager',
      timezone: 'Europe/London',
      city: 'London',
      country: 'United Kingdom',
      gender: 'male',
    });
  });

  it('PATCHes only what changed', () => {
    const c = saved();
    expect(contactPayload(contactFormValues(c), c)).toEqual({});
    expect(
      contactPayload(edit(contactFormValues(c), { city: 'Mumbai', gender: 'non_binary' }), c),
    ).toEqual({ city: 'Mumbai', gender: 'non_binary' });
  });

  it('never sends a still-pending profile field', () => {
    const c = legacy();
    const body = contactPayload(edit(contactFormValues(c), { designation: 'Analyst' }), c);
    expect(body).toEqual({ designation: 'Analyst' });
  });

  it('uses only gender values the backend accepts', () => {
    for (const g of CONTACT_GENDERS) {
      expect(contactPayload(filled({ gender: g })).gender).toBe(g);
    }
  });
});

describe('contactFieldErrors', () => {
  // The backend's real class-validator messages, joined by apiFetch.
  const badRequest = (...messages: string[]) => new ApiError(messages.join('; '), 400);

  it('puts each validation message on its field', () => {
    expect(
      contactFieldErrors(
        badRequest(
          'designation should not be empty',
          'city must be shorter than or equal to 120 characters',
          'timezone must be a valid IANA timezone such as Asia/Kolkata',
          'gender must be one of: female, male, non_binary, prefer_not_to_say',
          'country must be a string',
        ),
      ),
    ).toEqual({
      designation: 'Designation is required.',
      city: 'City must be 120 characters or fewer.',
      timezone: 'Choose a timezone from the list.',
      gender: 'Choose a gender from the list.',
      country: 'Country: must be a string',
    });
  });

  it('shows one message per field, preferring "is required"', () => {
    // What the API returns for { country: null }, in this order.
    expect(
      contactFieldErrors(
        badRequest(
          'country must be shorter than or equal to 120 characters',
          'country should not be empty',
          'country must be a string',
        ),
      ),
    ).toEqual({ country: 'Country is required.' });
  });

  it('leaves other errors for the banner', () => {
    expect(contactFieldErrors(badRequest('property foo should not exist'))).toEqual({});
    expect(contactFieldErrors(new ApiError('city should not be empty', 500))).toEqual({});
    expect(contactFieldErrors(new Error('city should not be empty'))).toEqual({});
  });
});

/**
 * A fake /api/contacts following the backend: POST requires the five fields; PATCH
 * applies only the fields sent and rejects null for them; GET returns what was stored.
 */
function fakeContactsApi(seed: Contact[] = []) {
  const db = new Map(seed.map((c) => [c.id, c]));
  const check = (body: ContactInput, creating: boolean) => {
    const messages: string[] = [];
    for (const f of PROFILE_FIELDS) {
      if (creating && body[f] === undefined) messages.push(`${f} should not be empty`);
      if (body[f] === null) messages.push(`${f} should not be empty`);
      const v = body[f];
      if (typeof v === 'string' && v.length > 120) {
        messages.push(`${f} must be shorter than or equal to 120 characters`);
      }
    }
    if (messages.length) throw new ApiError(messages.join('; '), 400);
  };
  return {
    post(body: ContactInput): Contact {
      check(body, true);
      const created = { ...saved(), ...body, id: `c${db.size + 1}` } as Contact;
      db.set(created.id, created);
      return created;
    },
    patch(id: string, body: ContactInput): Contact {
      check(body, false);
      const updated = { ...db.get(id)!, ...body } as Contact;
      db.set(id, updated);
      return updated;
    },
    get: (id: string) => db.get(id)!,
  };
}

describe('Add / Edit contact against the API', () => {
  it('creates, fetches, edits and re-fetches the five fields', () => {
    const api = fakeContactsApi();
    const created = api.post(contactPayload(filled()));
    const fetched = api.get(created.id);
    expect(fetched).toMatchObject({
      designation: 'Product Manager',
      timezone: 'Europe/London',
      city: 'London',
      country: 'United Kingdom',
      gender: 'male',
    });

    // Edit opens with the fetched values and saves one change.
    const values = edit(contactFormValues(fetched), { designation: 'Head of Product' });
    expect(validateContactForm(values, fetched)).toEqual({});
    api.patch(fetched.id, contactPayload(values, fetched));
    expect(api.get(created.id)).toMatchObject({
      designation: 'Head of Product',
      city: 'London',
      gender: 'male',
    });
  });

  it('fills in an older contact one field at a time without sending blanks', () => {
    const api = fakeContactsApi([legacy()]);
    const c = api.get('c1');
    const body = contactPayload(edit(contactFormValues(c), { city: 'Delhi' }), c);
    expect(() => api.patch('c1', body)).not.toThrow();
    expect(api.get('c1')).toMatchObject({ city: 'Delhi', designation: null, gender: null });
  });

  it('shows a server validation error on the field', () => {
    const api = fakeContactsApi();
    let error: unknown;
    try {
      api.post({ ...contactPayload(filled()), city: 'x'.repeat(121) });
    } catch (err) {
      error = err;
    }
    expect(contactFieldErrors(error)).toEqual({ city: 'City must be 120 characters or fewer.' });
  });
});

describe('contact form wiring', () => {
  const modal = readFileSync(
    join(__dirname, '../components/contacts/contact-form-modal.tsx'),
    'utf8',
  );
  const page = readFileSync(join(__dirname, '../app/(app)/contacts/page.tsx'), 'utf8');

  it('renders an input for each of the five fields', () => {
    expect(modal).toContain("textField('designation'");
    expect(modal).toContain("textField('city'");
    expect(modal).toContain("textField('country'");
    expect(modal).toContain('<TimezoneSelect');
    expect(modal).toContain('CONTACT_GENDERS.map');
  });

  it('validates, then submits the payload, and maps server errors to fields', () => {
    expect(modal).toContain('validateContactForm(values, contact)');
    expect(modal).toContain('onSubmit(contactPayload(values, contact))');
    expect(modal).toContain('contactFieldErrors(err)');
  });

  it('the page POSTs new contacts and PATCHes edits with that payload', () => {
    expect(page).toMatch(
      /`\/api\/contacts\/\$\{editing\.id\}`, \{\s*method: 'PATCH',\s*body: JSON\.stringify\(input\)/,
    );
    expect(page).toMatch(
      /'\/api\/contacts', \{\s*method: 'POST',\s*body: JSON\.stringify\(input\)/,
    );
  });
});
