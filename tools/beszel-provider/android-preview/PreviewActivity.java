package ca.htko.ultracraft.a2uipreview;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.graphics.Color;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import dalvik.system.DexClassLoader;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.lang.reflect.*;
import java.util.*;

/** Local test harness. Loads the vendor renderer without installing its launcher. */
public class PreviewActivity extends Activity {
  private final List<View> cards = new ArrayList<>();
  private Class<?> renderer;
  private JSONObject bundle;
  private int errors;

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    android.view.WindowManager.LayoutParams window = getWindow().getAttributes();
    window.layoutInDisplayCutoutMode = android.os.Build.VERSION.SDK_INT >= 30 ? 3 : 1;
    getWindow().setAttributes(window);
    getWindow().getDecorView().setSystemUiVisibility(5894);
    try {
      File apk = new File(getCodeCacheDir(), "renderer.apk");
      if (apk.exists()) apk.delete();
      try (InputStream source = getAssets().open("renderer.apk"); OutputStream destination = new FileOutputStream(apk)) {
        byte[] buffer = new byte[65536]; int count;
        while ((count = source.read(buffer)) != -1) destination.write(buffer, 0, count);
      }
      apk.setReadOnly();
      ClassLoader loader = new DexClassLoader(apk.getPath(), getCodeCacheDir().getPath(), null, getClassLoader());
      renderer = loader.loadClass("org.a2ui.android.v0_9_1.A2uiView");
      bundle = new JSONObject(readAsset("cards.json"));
      LinearLayout row = new LinearLayout(this);
      row.setOrientation(LinearLayout.HORIZONTAL);
      row.setPadding(16, 20, 16, 20);
      row.setBackgroundColor(Color.rgb(15, 17, 21));
      setContentView(row);
      JSONArray items = bundle.getJSONArray("items");
      for (int i = 0; i < items.length(); i++) {
        JSONObject item = items.getJSONObject(i);
        View view = (View) renderer.getConstructor(Context.class).newInstance(this);
        Class<?> listener = loader.loadClass("org.a2ui.android.v0_9_1.A2uiErrorListener");
        Object observer = Proxy.newProxyInstance(loader, new Class<?>[]{listener}, (proxy, method, args) -> {
          if (method.getName().equals("onError")) { errors++; android.util.Log.e("A2uiPreview", Arrays.toString(args)); }
          return null;
        });
        renderer.getMethod("setErrorListener", listener).invoke(view, observer);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(bundle.getInt("width"), bundle.getInt("height"));
        params.setMargins(0, 0, 20, 0);
        row.addView(view, params);
        JSONArray messages = item.getJSONArray("ui");
        for (int j = 0; j < messages.length(); j++) render(view, messages.getJSONObject(j).toString());
        fillSurface(view, item.getString("layoutId"));
        cards.add(view);
      }
      row.postDelayed(() -> {
        try {
          String mode = getIntent().getStringExtra("mode");
          if ("updates".equals(mode) || "unavailable".equals(mode)) {
            JSONArray updates = bundle.getJSONArray(mode);
            for (int i = 0; i < cards.size(); i++) {
              render(cards.get(i), updates.getJSONObject(i).getString("dataModel"));
              fillSurface(cards.get(i), items.getJSONObject(i).getString("layoutId"));
            }
          }
          row.postDelayed(() -> saveReport(row), 1000);
        } catch (Exception e) { fail(e); }
      }, 1000);
    } catch (Exception e) { fail(e); }
  }

  private void render(View view, String json) throws Exception {
    renderer.getMethod("render", String.class).invoke(view, json);
  }

  // Mirror LineOS A2UIController.fillSurface for the fixed-size homescreen slot.
  private void fillSurface(View view, String id) throws Exception {
    ViewGroup surface = (ViewGroup) renderer.getMethod("getSurfaceView", String.class).invoke(view, id);
    ((ViewGroup) surface.getParent()).setLayoutParams(new FrameLayout.LayoutParams(-1, -1));
    surface.setLayoutParams(new LinearLayout.LayoutParams(-1, -1));
    for (int i = 0; i < surface.getChildCount(); i++) surface.getChildAt(i).setLayoutParams(new FrameLayout.LayoutParams(-1, -1));
  }

  private void saveReport(View root) {
    try {
      JSONArray texts = new JSONArray(); collect(root, texts);
      JSONObject report = new JSONObject().put("rendererErrors", errors).put("texts", texts);
      try (FileWriter writer = new FileWriter(new File(getFilesDir(), "report.json"))) { writer.write(report.toString(2)); }
      android.util.Log.i("A2uiPreview", "REPORT_READY");
    } catch (Exception e) { fail(e); }
  }

  private void collect(View view, JSONArray texts) throws Exception {
    if (view instanceof TextView) {
      TextView text = (TextView) view;
      int[] location = new int[2]; view.getLocationOnScreen(location);
      android.graphics.Rect visible = new android.graphics.Rect();
      boolean shown = view.getGlobalVisibleRect(visible);
      texts.put(new JSONObject().put("text", text.getText()).put("x", location[0]).put("y", location[1])
        .put("width", view.getWidth()).put("height", view.getHeight()).put("lines", text.getLineCount())
        .put("fullyVisible", shown && visible.width() == view.getWidth() && visible.height() == view.getHeight()));
    }
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); i++) collect(group.getChildAt(i), texts);
    }
  }

  private String readAsset(String name) throws Exception {
    try (InputStream input = getAssets().open(name); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
      byte[] buffer = new byte[8192]; int count;
      while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
      return output.toString("UTF-8");
    }
  }

  private void fail(Exception error) {
    android.util.Log.e("A2uiPreview", "Preview failed", error);
    TextView text = new TextView(this); text.setText("Preview failed: " + error); setContentView(text);
  }
}
