# The model and the voices offered (id, name, accent): American "a…", British "b…". These are the English voices
# graded C or better in the model's VOICES.md, best first within each group; the rest (D and F) had too little
# training audio. Kept apart from server.py so that changing the server doesn't fetch the model again.
REPO = 'hexgrad/Kokoro-82M'
VOICES = [
    ('af_heart', 'Heart', 'US'), ('af_bella', 'Bella', 'US'), ('af_nicole', 'Nicole', 'US'), ('af_aoede', 'Aoede', 'US'),
    ('af_kore', 'Kore', 'US'), ('af_sarah', 'Sarah', 'US'),
    ('am_michael', 'Michael', 'US'), ('am_fenrir', 'Fenrir', 'US'), ('am_puck', 'Puck', 'US'),
    ('bf_emma', 'Emma', 'UK'), ('bf_isabella', 'Isabella', 'UK'),
    ('bm_george', 'George', 'UK'), ('bm_fable', 'Fable', 'UK'),
]
