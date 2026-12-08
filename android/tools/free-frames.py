# Makes Spleeter's vocals model (sherpa-onnx export, fixed at 512 frames,
# about 12 s) take any number of frames that is a multiple of 64, so the app
# can run it live on short windows (VoiceSplitter.WINDOW). Run by the APK
# workflow: python3 free-frames.py in.onnx out.onnx
import sys
import onnx

model = onnx.load(sys.argv[1])
for value in list(model.graph.input) + list(model.graph.output):
    value.type.tensor_type.shape.dim[2].dim_param = 'frames'
del model.graph.value_info[:]  # stale inner shapes would only warn
onnx.save(model, sys.argv[2])
print('frames freed:', sys.argv[2])
