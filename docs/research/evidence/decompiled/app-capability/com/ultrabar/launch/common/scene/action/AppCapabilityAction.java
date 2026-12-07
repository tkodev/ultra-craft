package com.ultrabar.launch.common.scene.action;

import androidx.media3.extractor.metadata.icy.IcyHeaders;
import com.alibaba.fastjson.JSONObject;
import com.ultrabar.launch.common.manager.PluginServerManager;
import com.ultrabar.plugin.model.CallResultPayload;
import com.ultrabar.smart.bean.ActionConfig;
import com.ultrabar.smart.scene.base.BaseAction;
import com.ultrabar.smart.scene.core.ActionCallback;
import com.ultrabar.smart.scene.enums.ActionType;
import java.util.Map;
import java.util.function.Consumer;
import xilef.util.base.LogUtils;

/* JADX INFO: loaded from: classes3.dex */
public class AppCapabilityAction extends BaseAction {
    public static final String TAG = "AppCapabilityAction";

    public static class CallRequest {
        public String actionId;
        public String packageName;
        public Map<String, Object> params;
    }

    @Override // com.ultrabar.smart.scene.action.IAction
    public void execute(ActionConfig actionConfig, final ActionCallback actionCallback) throws Exception {
        try {
            CallRequest callRequest = (CallRequest) JSONObject.parseObject(actionConfig.getValueToStr(IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE), CallRequest.class);
            PluginServerManager.getInstance().call(callRequest.packageName, callRequest.actionId, callRequest.params).thenAccept(new Consumer() { // from class: com.ultrabar.launch.common.scene.action.AppCapabilityAction$$ExternalSyntheticLambda0
                @Override // java.util.function.Consumer
                public final void accept(Object obj) {
                    this.f$0.m586lambda$execute$0$comultrabarlaunchcommonsceneactionAppCapabilityAction(actionCallback, (CallResultPayload) obj);
                }
            });
        } catch (Exception e) {
            actionCallback.onError(e.getMessage());
            e.printStackTrace();
        }
    }

    /* JADX INFO: renamed from: lambda$execute$0$com-ultrabar-launch-common-scene-action-AppCapabilityAction, reason: not valid java name */
    /* synthetic */ void m586lambda$execute$0$comultrabarlaunchcommonsceneactionAppCapabilityAction(ActionCallback actionCallback, CallResultPayload callResultPayload) {
        LogUtils.d(TAG, "能力调用返回:%s", JSONObject.toJSON(callResultPayload));
        actionCallback.onComplete(getType());
    }

    @Override // com.ultrabar.smart.scene.base.BaseAction, com.ultrabar.smart.scene.core.SceneRule
    public String getType() {
        return ActionType.APP_CAPABILITY.name();
    }
}