import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountIssues, passwordFeedback} from '../src/lib/validators.ts';

test('registration limits, optional email and password match', () => {
  const valid = {username:'abc', password:'secret', confirmPassword:'secret', phone:'13800000000',code:'123456'};
  assert.deepEqual(accountIssues('register',valid),{});
  for (const length of [2,3,50,51]) {
    assert.equal(!!accountIssues('register',{...valid,username:'a'.repeat(length)}).username,[2,51].includes(length));
  }
  for (const length of [5,6,100,101]) {
    const password='a'.repeat(length);
    assert.equal(!!accountIssues('register',{...valid,password,confirmPassword:password}).password,[5,101].includes(length));
  }
  for (const [field,value] of Object.entries({email:'bad',phone:'123',code:'12345x',password:'      ',confirmPassword:'secret2'})) {
    assert.ok(accountIssues('register',{...valid,[field]:value})[field]);
  }
  assert.notEqual(passwordFeedback('abcdef'), passwordFeedback('Example-123456'));
});

test('existing passwords, whitespace, phone and SMS code', () => {
  assert.deepEqual(accountIssues('password',{username:'a',password:'b'}),{});
  assert.equal(Object.keys(accountIssues('password',{username:' ',password:' '})).length,2);
  assert.deepEqual(accountIssues('sms',{phone:'13800000000',code:'012345'}),{});
  assert.equal(Object.keys(accountIssues('sms',{phone:'',code:'1'})).length,2);
});
