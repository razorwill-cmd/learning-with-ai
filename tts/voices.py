# The model and the voices offered (id, name, accent): American "a…", British "b…". Kept apart from server.py so
# that changing the server doesn't fetch the model again while the image is built.
REPO = 'hexgrad/Kokoro-82M'
VOICES = [('af_heart', 'Heart', 'US'), ('af_bella', 'Bella', 'US'), ('am_michael', 'Michael', 'US'),
          ('bf_emma', 'Emma', 'UK'), ('bm_george', 'George', 'UK'), ('bm_fable', 'Fable', 'UK')]
