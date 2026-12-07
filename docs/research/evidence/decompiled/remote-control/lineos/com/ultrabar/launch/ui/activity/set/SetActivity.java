package com.ultrabar.launch.ui.activity.set;

import android.content.ComponentName;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import androidx.lifecycle.Observer;
import androidx.lifecycle.ViewModelProvider;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import com.chad.library.adapter4.BaseQuickAdapter;
import com.ultrabar.launch.R;
import com.ultrabar.launch.common.adapter.SetAdapter;
import com.ultrabar.launch.common.base.BaseActivity;
import com.ultrabar.launch.common.bean.SetData;
import com.ultrabar.launch.common.mvvm.factory.ViewModelFactory;
import com.ultrabar.launch.common.mvvm.model.SetViewModel;
import com.ultrabar.launch.common.utils.AnimatorUtils;
import com.ultrabar.launch.ui.activity.set.display.DisplayActivity;
import com.ultrabar.launch.ui.activity.set.display.ScreensaverActivity;
import com.ultrabar.launch.ui.activity.set.display.TimeImageActivity;
import com.ultrabar.launch.ui.activity.set.time.TimeActivity;
import com.ultrabar.launch.ui.activity.set.wifi.WifiActivity;
import java.util.List;

/* JADX INFO: loaded from: classes3.dex */
public class SetActivity extends BaseActivity implements BaseQuickAdapter.OnItemClickListener<SetData> {
    private SetAdapter mAdapter;
    private SetViewModel mSetViewMode;

    @Override // androidx.fragment.app.FragmentActivity, androidx.activity.ComponentActivity, androidx.core.app.ComponentActivity, android.app.Activity
    protected void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        setContentView(R.layout.activity_set);
        this.mSetViewMode = (SetViewModel) new ViewModelProvider(this, new ViewModelFactory(this)).get(SetViewModel.class);
        this.mAdapter = new SetAdapter();
        RecyclerView recyclerView = (RecyclerView) findViewById(R.id.recycle_view);
        recyclerView.setAdapter(this.mAdapter);
        recyclerView.setLayoutManager(new LinearLayoutManager(this, 0, false));
        recyclerView.addItemDecoration(getPaddingDecoration(R.dimen.dp_20));
        this.mAdapter.setOnItemClickListener(this);
        this.mSetViewMode.getMenusList().observe(this, new Observer<List<SetData>>() { // from class: com.ultrabar.launch.ui.activity.set.SetActivity.1
            @Override // androidx.lifecycle.Observer
            public void onChanged(List<SetData> list) {
                SetActivity.this.mAdapter.setItems(list);
            }
        });
    }

    @Override // androidx.fragment.app.FragmentActivity, android.app.Activity
    protected void onResume() {
        super.onResume();
        init();
    }

    private void init() {
        this.mSetViewMode.load();
    }

    @Override // com.chad.library.adapter4.BaseQuickAdapter.OnItemClickListener
    public void onClick(BaseQuickAdapter<SetData, ?> baseQuickAdapter, View view, int i) {
        final SetData item = baseQuickAdapter.getItem(i);
        AnimatorUtils.scaleTap(view, new Runnable() { // from class: com.ultrabar.launch.ui.activity.set.SetActivity$$ExternalSyntheticLambda0
            @Override // java.lang.Runnable
            public final void run() {
                this.f$0.m688lambda$onClick$0$comultrabarlaunchuiactivitysetSetActivity(item);
            }
        });
    }

    /* JADX INFO: Access modifiers changed from: private */
    /* JADX INFO: renamed from: startActivity, reason: merged with bridge method [inline-methods] */
    public void m688lambda$onClick$0$comultrabarlaunchuiactivitysetSetActivity(SetData setData) {
        if (setData.getType() == SetData.Type.DISPLAY) {
            startActivity(new Intent(this, (Class<?>) DisplayActivity.class));
            return;
        }
        if (setData.getType() == SetData.Type.AUTH) {
            Intent intent = new Intent();
            intent.setComponent(new ComponentName("com.ultrabar.hub", "com.ultrabar.hub.activity.AuthActivity"));
            startActivity(intent);
            return;
        }
        if (setData.getType() == SetData.Type.NETWORK) {
            startActivity(new Intent(this, (Class<?>) WifiActivity.class));
            return;
        }
        if (setData.getType() == SetData.Type.SOUND) {
            startActivity(new Intent(this, (Class<?>) SoundActivity.class));
            return;
        }
        if (setData.getType() == SetData.Type.SCREEN) {
            startActivity(new Intent(this, (Class<?>) ScreensaverActivity.class));
            return;
        }
        if (setData.getType() == SetData.Type.TIME) {
            startActivity(new Intent(this, (Class<?>) TimeActivity.class));
            return;
        }
        if (setData.getType() == SetData.Type.TIME_IMAGE) {
            startActivity(new Intent(this, (Class<?>) TimeImageActivity.class));
        } else if (setData.getType() == SetData.Type.ABOUT) {
            startActivity(new Intent(this, (Class<?>) AboutActivity.class));
        } else if (setData.getType() == SetData.Type.CLEAN_MODE) {
            startActivity(new Intent(this, (Class<?>) CleanActivity.class));
        }
    }
}