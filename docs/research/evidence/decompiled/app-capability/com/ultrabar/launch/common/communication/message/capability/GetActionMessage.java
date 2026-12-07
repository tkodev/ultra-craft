package com.ultrabar.launch.common.communication.message.capability;

import com.ultrabar.launch.common.communication.message.IMessage;
import com.ultrabar.launch.common.communication.message.IReply;
import com.ultrabar.launch.common.communication.message.base.AbstractBaseMessage;
import com.ultrabar.launch.common.communication.message.base.MessageContext;
import com.ultrabar.launch.common.manager.PluginServerManager;
import com.ultrabar.plugin.model.Features;

/* JADX INFO: loaded from: classes3.dex */
public class GetActionMessage extends AbstractBaseMessage implements IMessage {
    @Override // com.ultrabar.launch.common.communication.message.IMessage
    public void onMessage(MessageContext messageContext, IReply iReply) {
        try {
            success(iReply, PluginServerManager.getInstance().getSession(messageContext.parseStr()).actions(Features.CALL));
        } catch (Exception e) {
            e.printStackTrace();
            failure(iReply, e.getMessage());
        }
    }
}