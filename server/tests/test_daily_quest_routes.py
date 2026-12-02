import os
import unittest
from unittest.mock import Mock, patch
from flask import Flask
from daily_quest_routes import register_daily_quest_routes

OWNER='00000000-0000-4000-8000-000000000001'
URL='https://gouhhltupxaycuysdtrw.supabase.co'
class DailyQuestRoutes(unittest.TestCase):
 def setUp(self):
  self.env=patch.dict(os.environ, {'NOVA_DAILY_QUESTS_ENABLED':'true'});self.env.start();self.addCleanup(self.env.stop)
  self.verify=Mock(return_value={'id':OWNER,'is_anonymous':False})
  self.rpc_patch=patch('daily_quest_routes.requests.post');self.rpc=self.rpc_patch.start();self.addCleanup(self.rpc_patch.stop)
  self.rpc.return_value.status_code=200
  self.payload={'status':'applied','dateKey':'2026-12-02','coins_awarded':20,'balance':57,'quests':[{'id':id,'target':1,'rewardCoins':20,'progress':1,'claimed':False} for id in ('complete_quiz','quiz_correct_10','quiz_score_80')],'bonusClaimed':False,'bonusRewardCoins':40}
  self.rpc.return_value.json.return_value={**self.payload,'private':'secret'}
 def client(self,url=URL,token='synthetic'):
  app=Flask(__name__)
  register_daily_quest_routes(app,supabase_url=url,extract_bearer_token=lambda:token,verify_access_token=self.verify,headers_for_service=lambda x:x)
  return app.test_client()
 def test_auth_and_financial_fields(self):
  r=self.client().post('/api/wallet/daily-quests',json={'claim':'complete_quiz'})
  self.assertEqual(r.json,self.payload);self.assertEqual(r.headers['Cache-Control'],'no-store, private')
  self.assertEqual(self.rpc.call_args.kwargs['json'],{'p_user_id':OWNER,'p_claim':'complete_quiz'})
  self.assertEqual(self.client(token=None).post('/api/wallet/daily-quests',json={}).status_code,401)
  self.verify.return_value={'id':OWNER,'is_anonymous':True}
  self.assertEqual(self.client().post('/api/wallet/daily-quests',json={}).status_code,401)
 def test_forged_claim_inputs(self):
  for data in ({'claim':'bogus'},{'claim':'bonus','coins':999},{'user_id':OWNER},{'progress':50}):
   self.assertEqual(self.client().post('/api/wallet/daily-quests',json=data).status_code,400)
  self.rpc.assert_not_called()
 def test_explicit_rollout_required(self):
  with patch.dict(os.environ,{'NOVA_DAILY_QUESTS_ENABLED':''}):self.assertEqual(self.client().post('/api/wallet/daily-quests',json={}).status_code,503)
  production='https://owlbqyiqsyfcrpqqfacp.supabase.co'
  self.assertEqual(self.client(production).post('/api/wallet/daily-quests',json={}).status_code,503)
  with patch.dict(os.environ,{'NOVA_WALLET_SUPABASE_URL':production}):
   self.assertEqual(self.client(production).post('/api/wallet/daily-quests',json={}).status_code,200)
   self.assertTrue(self.rpc.call_args.args[0].startswith(production))

 def test_malformed_result_rejected(self):
  for patch_value in ({'status':'unknown'},{'balance':-1},{'balance':True},{'quests':[]},{'bonusClaimed':1}):
   self.rpc.return_value.json.return_value={**self.payload,**patch_value}
   self.assertEqual(self.client().post('/api/wallet/daily-quests',json={}).status_code,503)
