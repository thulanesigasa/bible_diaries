import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmSignupCode,readSignupCodeInput,verifySignupCode} from '../../shared/signup-otp.mjs';

test('verifies a pasted signup code and requires a confirmed Auth session',async()=>{
  const email='someone@example.com';
  const auth={verifyOtp:async params=>{
    assert.deepEqual(params,{email,token:'012345',type:'email'});
    return {data:{session:{},user:{email_confirmed_at:'2026-12-01T12:00:00Z'}}};
  }};
  assert.equal(await verifySignupCode(auth,' Someone@Example.com ','012 345'),true);
  assert.equal(await verifySignupCode(auth,email,'01234'),false);
  assert.equal(await verifySignupCode({verifyOtp:async()=>({data:{session:{},user:{}}})},email,'012345'),false);
  assert.equal(await verifySignupCode({verifyOtp:async()=>({error:{code:'otp_expired'}})},email,'012345'),false);
});

test('submits the complete eight-digit code, including a leading zero, without truncation',async()=>{
  const email='someone@example.com';
  const seen=[];
  const auth={verifyOtp:async params=>{
    seen.push(params);
    return {data:{session:{},user:{email_confirmed_at:'2026-12-01T12:00:00Z'}}};
  }};
  assert.equal(await verifySignupCode(auth,email,' 0832 6471 '),true);
  assert.equal(await verifySignupCode(auth,email,'08326471002'),false);
  assert.equal(await verifySignupCode(auth,email,'083x6471'),false);
  assert.deepEqual(seen,[{email,token:'08326471',type:'email'}]);
});

test('auto-submit waits for all eight digits, accepts paste and never truncates extra digits',()=>{
  for(let count=0;count<8;count++){
    const digits='01234567'.slice(0,count);
    assert.deepEqual(readSignupCodeInput(digits), {digits,complete:false});
  }
  assert.deepEqual(readSignupCodeInput('01234567'), {digits:'01234567',complete:true});
  assert.deepEqual(readSignupCodeInput('0123 4567'), {digits:'01234567',complete:true});
  assert.deepEqual(readSignupCodeInput('012345678'), {digits:'012345678',complete:false});
});

test('temporary verification failures can be retried instead of marking a code invalid',async()=>{
  const error={name:'AuthRetryableFetchError',status:0};
  await assert.rejects(confirmSignupCode({verifyOtp:async()=>({error})},'person@example.com','01234567'),
    (cause)=>cause===error);
});
