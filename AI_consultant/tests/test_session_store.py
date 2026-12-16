import os
from unittest import TestCase
from unittest.mock import patch
from types import SimpleNamespace

with patch.dict(os.environ, {"PG_PORT":"5432","PG_HOST":"127.0.0.1"}), patch("dotenv.load_dotenv"):
    from main import Session, SessionManager
    import session_store


class SessionStoreTest(TestCase):
    def test_compatibility_and_resume(self):
        self.assertIs(SessionManager, session_store.SessionManager)
        self.assertIs(Session, session_store.Session)
        with patch('db.get_cached_active_session', return_value=None):
            manager = SessionManager(SimpleNamespace(session_auto_save=True, session_max_history=2))
        self.assertIsNone(manager.current())
        session = Session.from_dict(dict(session_id='qa', messages=[{'role':'user','content':'hello'}]))
        with patch('session_store.get_db') as db:
            manager.save(session)
            db.assert_not_called()
            session.messages.append({'role':'assistant','content':'answer'})
            manager.save(session)
            manager.save(session)
            db.assert_called_once()
            db.return_value.__enter__.return_value.add.assert_called_once()
        self.assertEqual(session.to_dict()['_saved_msg_count'], 2)
