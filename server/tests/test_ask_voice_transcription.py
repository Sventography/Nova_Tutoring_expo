"""The transcription upload must survive the installed OpenAI SDK's file check.

Quota tests replace the provider, so they never reach extract_files. This
builds the real multipart request and stops it with httpx2.MockTransport.
openai 3.66.0 vendors that client as httpx2; a custom file-like object raises
RuntimeError before the transport runs.
"""
import os
import unittest
from unittest.mock import patch

import httpx2
from openai import OpenAI

from ask_voice import VoiceUpload, transcribe_question_audio

_ISOLATED_ENV = {
    "OPENAI_API_KEY": "",
    "OPENAI_TRANSCRIBE_MODEL": "",
    "OPENAI_TRANSCRIBE_INPUT_COST_PER_1M": "",
    "OPENAI_TRANSCRIBE_OUTPUT_COST_PER_1M": "",
    "OPENAI_TRANSCRIBE_COST_PER_MINUTE": "",
}


def _recording() -> bytes:
    return b"RIFF" + b"\x24\x00\x00\x00" + b"WAVEfmt " + b"UNIQUE_AUDIO_BYTES_9f3c" + b"\x00" * 16


class TranscriptionFileShapeTests(unittest.TestCase):
    def test_real_sdk_accepts_named_bytes_tuple_without_a_network_call(self):
        payload = _recording()
        seen = {}

        def handler(request: httpx2.Request) -> httpx2.Response:
            seen["url"] = str(request.url)
            seen["body"] = request.content
            seen["authorization"] = request.headers.get("authorization")
            return httpx2.Response(
                200,
                json={
                    "text": "What is photosynthesis?",
                    "usage": {
                        "type": "tokens",
                        "input_tokens": 80,
                        "output_tokens": 20,
                        "total_tokens": 100,
                    },
                },
            )

        with patch.dict(os.environ, _ISOLATED_ENV, clear=False), \
             httpx2.Client(transport=httpx2.MockTransport(handler)) as http_client:
            client = OpenAI(
                api_key="test-not-a-real-key",
                base_url="https://openai.invalid/v1",
                max_retries=0,
                http_client=http_client,
            )
            text, cost = transcribe_question_audio(
                client,
                VoiceUpload(
                    payload=payload,
                    content_type="audio/wav",
                    filename="question.wav",
                    personality=None,
                    archive_client_managed=False,
                ),
            )

        self.assertEqual(text, "What is photosynthesis?")
        self.assertEqual(cost, round((80 * 1.25 + 20 * 5) / 1_000_000, 8))
        self.assertTrue(seen["url"].startswith("https://openai.invalid/"))
        self.assertIn("/audio/transcriptions", seen["url"])
        body = seen["body"]
        self.assertIn(b'filename="question.wav"', body)
        self.assertIn(b"Content-Type: audio/wav", body)
        self.assertIn(b"gpt-4o-mini-transcribe", body)
        self.assertIn(payload, body)
        self.assertEqual(seen["authorization"], "Bearer test-not-a-real-key")
        self.assertNotIn(b"test-not-a-real-key", body)
