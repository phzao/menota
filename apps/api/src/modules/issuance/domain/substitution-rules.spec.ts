import { substitutionBlock, substitutionStatus } from './substitution-rules';

function substitution(state: string, unconfirmedRejection = false) {
  return { id: `operation-${state}`, state, unconfirmedRejection };
}

describe('substitutionBlock', () => {
  it('releases the original after a discard or a rejection by rule', () => {
    expect(
      substitutionBlock([substitution('discarded'), substitution('rejected')]),
    ).toBeNull();
  });

  it.each([
    'allocated',
    'signed',
    'submitting',
    'uncertain',
    'needs_attention',
  ])('blocks while a substitution is %s', (state) => {
    expect(
      substitutionBlock([substitution('discarded'), substitution(state)]),
    ).toEqual({
      operationId: `operation-${state}`,
      reason: 'substitution_in_progress',
    });
  });

  it('keeps an authorized substitution final', () => {
    expect(substitutionBlock([substitution('authorized')])).toMatchObject({
      reason: 'substitution_authorized',
    });
  });

  it('blocks a manual rejection until it is confirmed', () => {
    expect(substitutionBlock([substitution('rejected', true)])).toMatchObject({
      reason: 'manual_rejection_unconfirmed',
    });
  });
});

describe('substitutionStatus', () => {
  function facts(state: string, cancellation: string | null = null) {
    return { ...substitution(state), cancellation };
  }

  it.each([
    ['two authorized', [facts('authorized'), facts('authorized')], null],
    ['another in transit', [facts('authorized'), facts('submitting')], null],
    ['another uncertain', [facts('authorized'), facts('uncertain')], null],
    ['the original cancelled', [facts('authorized')], 'accepted'],
    ['the cancellation uncertain', [facts('authorized')], 'uncertain'],
  ])('reports a conflict with %s', (_label, substitutions, cancellation) => {
    expect(substitutionStatus(substitutions, cancellation)).toBe('conflict');
  });

  it('ends the conflict when one invoice is cancelled', () => {
    expect(
      substitutionStatus(
        [facts('authorized', 'accepted'), facts('authorized')],
        null,
      ),
    ).toBe('replaced');
  });

  it('keeps the original replaced after its substitution is cancelled', () => {
    expect(substitutionStatus([facts('authorized', 'accepted')], null)).toBe(
      'replaced',
    );
  });

  it.each([
    [
      [{ ...facts('rejected'), unconfirmedRejection: true }],
      null,
      'awaiting_confirmation',
    ],
    [[facts('signed')], null, 'in_progress'],
    [[facts('rejected')], 'pending', 'in_progress'],
    [[facts('rejected'), facts('discarded')], null, 'free'],
  ])('classifies %j with cancellation %s', (substitutions, state, expected) => {
    expect(substitutionStatus(substitutions, state)).toBe(expected);
  });
});
