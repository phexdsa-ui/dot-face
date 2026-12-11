package com.phex.dotface;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Text recognition for the IG event (IgRun): the game draws its own text,
 * so Android's screen dump (uiautomator) cannot see it. Google's on-phone
 * recognizer (ML Kit, through Play services: nothing leaves the phone)
 * reads a screenshot into lines with their boxes. Its Latin model reads the
 * buttons and numbers; names in Cyrillic or Chinese come out garbled, which
 * is why IgRun copies names with the game's own Copy instead of reading them.
 * Phone only: what it reads is checked through IgScreen (IgScreenTest).
 */
final class IgOcr {
    private static TextRecognizer recognizer;

    private IgOcr() { }

    private static synchronized TextRecognizer recognizer() {
        if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        return recognizer;
    }

    /** The screen (a JPEG from ShellService.jpeg) as lines. Runs on a worker thread. */
    static IgScreen read(byte[] jpeg) throws Exception {
        if (jpeg == null || jpeg.length == 0) throw new IllegalStateException("The screen could not be read (Shizuku?)");
        Bitmap b = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
        if (b == null) throw new IllegalStateException("The screen could not be read");
        try {
            Text text = Tasks.await(recognizer().process(InputImage.fromBitmap(b, 0)), 20, TimeUnit.SECONDS);
            List<IgScreen.Line> lines = new ArrayList<>();
            for (Text.TextBlock block : text.getTextBlocks()) {
                for (Text.Line line : block.getLines()) {
                    Rect r = line.getBoundingBox();
                    if (r == null) continue;
                    lines.add(new IgScreen.Line(line.getText(), r.left, r.top, r.right, r.bottom));
                }
            }
            return new IgScreen(lines, b.getWidth(), b.getHeight());
        } finally {
            b.recycle();
        }
    }
}
