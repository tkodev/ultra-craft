package dev.ultracraft.access;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/** Opens system settings only. No permissions, network access, or automatic writes. */
public final class MainActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int space = Math.round(12 * getResources().getDisplayMetrics().density);
        root.setPadding(space, space, space, space);
        TextView title = new TextView(this);
        title.setText("Ultra Craft Access · Android " + Build.VERSION.RELEASE
            + "\nChoose a settings screen. This app changes no settings itself.");
        title.setTextSize(16);
        root.addView(title);
        LinearLayout buttons = new LinearLayout(this);
        add(buttons, "Android Settings", Settings.ACTION_SETTINGS);
        add(buttons, "Developer options", Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS);
        add(buttons, "Wireless debugging", "android.settings.WIRELESS_DEBUGGING_SETTINGS");
        Button close = new Button(this);
        close.setText("Close");
        close.setOnClickListener(v -> finish());
        buttons.addView(close, new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(buttons);
        setContentView(root);
    }

    private void add(LinearLayout row, String label, String action) {
        Button button = new Button(this);
        button.setText(label);
        button.setOnClickListener(v -> {
            try {
                startActivity(new Intent(action));
            } catch (ActivityNotFoundException | SecurityException error) {
                Toast.makeText(this, "This firmware does not expose that screen.",
                    Toast.LENGTH_LONG).show();
            }
        });
        row.addView(button, new LinearLayout.LayoutParams(0, -2, 1));
    }
}
