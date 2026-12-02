"""Run while the image is built: download the model, the voices and misaki's English model, and speak a sentence in
each accent, so the service then runs offline."""
from kokoro import KModel, KPipeline
from voices import REPO, VOICES

model = KModel(repo_id=REPO).eval()
pipes = {lang: KPipeline(lang_code=lang, repo_id=REPO, model=model) for lang in ('a', 'b')}
for vid, _, _ in VOICES:
    pipes[vid[0]].load_voice(vid)
for vid in ('af_heart', 'bm_george'):
    seconds = sum(len(audio) for _, _, audio in pipes[vid[0]]('Hello, this is Kokoro.', voice=vid) if audio is not None) / 24000
    print('fetched; a test sentence in', vid, 'is', round(seconds, 2), 'seconds')
