import { describe, expect, it } from 'vitest';
import { ApiError, AuthRequiredError } from './api';
import { describeCampaignError } from './campaign-errors';

describe('describeCampaignError', () => {
  it('shows the server message for validation-style client errors', () => {
    const err = new ApiError('End date/time must be in the future', 400);
    expect(describeCampaignError(err, 'launch')).toBe('End date/time must be in the future');
  });

  it('never leaks server-error internals', () => {
    const err = new ApiError('MongoServerError: E11000 duplicate key at 10.0.0.4', 500);
    expect(describeCampaignError(err, 'create')).toBe("We couldn't create the program. Please try again.");
    expect(describeCampaignError(err, 'launch')).toBe("We couldn't launch the program. Please try again.");
  });

  it('does not invite a blind retry when a create or launch may have reached the server', () => {
    const net = new ApiError('Could not reach the server.', 0);
    expect(describeCampaignError(net, 'create')).toMatch(/Check the board before trying again/);
    expect(describeCampaignError(net, 'launch')).toMatch(/Refresh the program/);
    expect(describeCampaignError(net, 'load')).toMatch(/Check your connection/);
  });

  it('explains a missing permission', () => {
    const err = new ApiError('Forbidden resource', 403);
    expect(describeCampaignError(err, 'create')).toMatch(/permission/);
    expect(describeCampaignError(err, 'load')).toBe("You don't have permission to view programs.");
  });

  it('falls back for an empty message and for unexpected throws', () => {
    expect(describeCampaignError(new ApiError('  ', 400), 'create')).toMatch(/couldn't create/);
    expect(describeCampaignError(new TypeError('x is undefined'), 'create')).toMatch(/couldn't create/);
    expect(describeCampaignError('boom', 'launch')).toMatch(/couldn't launch/);
    expect(describeCampaignError(undefined, 'load')).toMatch(/Something went wrong/);
  });

  it('keeps the deliberate session-expired text', () => {
    expect(describeCampaignError(new AuthRequiredError('Your session has expired.'), 'create')).toBe(
      'Your session has expired.',
    );
  });
});
