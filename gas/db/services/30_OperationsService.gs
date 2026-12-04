/**
 * MN_PPTANSAIGON – Operations, Work Schedules, Sales Backlog, Notifications & Safe SystemSettings.
 */

function mnOpsIsStaffOrAdmin_(principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAssert_(
    ['ADMIN', 'STAFF'].includes(String(principal.userType || '').toUpperCase()),
    'Chỉ nhân sự nội bộ được truy cập nghiệp vụ vận hành.',
    'FORBIDDEN'
  );
}

function mnOpsGetWorkspace_(principal) {
  mnAuthzRequirePrincipal_(principal);
  const isStaff = ['ADMIN', 'STAFF'].includes(String(principal.userType || '').toUpperCase());
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  const usersById = {};
  MN_DB.all('Users').forEach(u => { usersById[String(u.user_id)] = u; });

  const myNotifications = MN_DB.all('Notifications')
    .filter(n => String(n.user_id) === String(principal.userId))
    .sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))
    .slice(0, 60)
    .map(n => ({
      notificationId: n.notification_id,
      userId: n.user_id,
      notificationType: n.notification_type || '',
      title: n.title || '',
      message: n.message || '',
      entityType: n.entity_type || '',
      entityId: n.entity_id || '',
      createdAt: n.created_at || '',
      readAt: n.read_at || '',
      status: n.notification_status || 'UNREAD'
    }));
  const unreadCount = myNotifications.filter(n => n.status === 'UNREAD').length;

  if (!isStaff) {
    return {
      success: true,
      notifications: myNotifications,
      unreadCount: unreadCount,
      workSchedules: [],
      salesBacklog: [],
      submissionBatches: [],
      eligibleOrders: [],
      auditLogs: [],
      systemSettings: []
    };
  }

  const workSchedules = MN_DB.all('WorkSchedules')
    .filter(w => isAdmin || String(w.user_id) === String(principal.userId))
    .sort((a, b) => String(b.work_date || '').localeCompare(String(a.work_date || '')))
    .slice(0, 150)
    .map(w => {
      const u = usersById[String(w.user_id)] || {};
      const ap = w.approved_by ? (usersById[String(w.approved_by)] || {}) : {};
      return {
        scheduleId: w.schedule_id,
        userId: w.user_id,
        userName: u.full_name || u.username || '',
        workDate: w.work_date || '',
        shiftCode: w.shift_code || 'DAY',
        isWorkingDay: w.is_working_day === true,
        startTime: w.start_time || '',
        endTime: w.end_time || '',
        approvedBy: w.approved_by || '',
        approvedByName: ap.full_name || '',
        scheduleStatus: w.schedule_status || 'REQUESTED',
        notes: w.notes || ''
      };
    });

  const canReadBacklog = isAdmin || mnAuthzHasPermission_(principal, 'ORDER.READ') || mnAuthzHasPermission_(principal, 'REPORT.KPI.READ');
  let salesBacklog = [];
  let submissionBatches = [];
  let eligibleOrders = [];
  if (canReadBacklog) {
    const ordersById = {};
    MN_DB.all('SalesOrders').forEach(o => { ordersById[String(o.sales_order_id)] = o; });

    const prodsById = {};
    MN_DB.all('Products').forEach(p => { prodsById[String(p.product_id)] = p; });
    const itemsByOrder = {};
    MN_DB.all('SalesOrderItems').forEach(it => {
      const oid = String(it.sales_order_id);
      if (!itemsByOrder[oid]) itemsByOrder[oid] = [];
      itemsByOrder[oid].push(it);
    });

    const backlogByOrder = {};
    salesBacklog = MN_DB.all('SalesBacklog')
      .filter(b => isAdmin || String(b.sales_user_id) === String(principal.userId))
      .sort((a, b) => Date.parse(b.eligible_at || 0) - Date.parse(a.eligible_at || 0))
      .slice(0, 150)
      .map(b => {
        backlogByOrder[String(b.sales_order_id)] = b;
        const ord = ordersById[String(b.sales_order_id)] || {};
        const su = usersById[String(b.sales_user_id)] || {};
        return {
          backlogId: b.backlog_id,
          salesOrderId: b.sales_order_id,
          orderCode: ord.order_code || '',
          salesUserId: b.sales_user_id,
          salesUserName: su.full_name || su.username || '',
          eligibleQuantity: Number(b.eligible_quantity || 0),
          eligibleCartons: Number(b.eligible_cartons || 0),
          backlogStatus: b.backlog_status || '',
          eligibleAt: b.eligible_at || '',
          submittedAt: b.submitted_at || '',
          submissionBatchId: b.submission_batch_id || ''
        };
      });

    MN_DB.all('SalesBacklog').forEach(b => { backlogByOrder[String(b.sales_order_id)] = b; });

    MN_DB.all('SalesOrders').forEach(o => {
      if (String(o.delivery_status) !== 'DELIVERED') return;
      if (!isAdmin && String(o.sales_user_id || '') !== String(principal.userId)) return;
      const existing = backlogByOrder[String(o.sales_order_id)];
      if (existing && String(existing.backlog_status) !== 'PENDING') return;
      const lines = itemsByOrder[String(o.sales_order_id)] || [];
      let qty = 0, cartons = 0;
      lines.forEach(it => {
        const q = Number(it.quantity_delivered || it.quantity_confirmed || it.quantity_ordered || 0);
        const cq = Number((prodsById[String(it.product_id)] || {}).carton_quantity || 1);
        qty += q;
        cartons += cq > 0 ? Math.round((q / cq) * 100) / 100 : q;
      });
      if (qty <= 0) return;
      const su = usersById[String(o.sales_user_id || principal.userId)] || {};
      eligibleOrders.push({
        orderId: o.sales_order_id,
        orderCode: o.order_code || '',
        orderDate: o.order_date || '',
        salesUserId: o.sales_user_id || principal.userId,
        salesUserName: su.full_name || su.username || '',
        grandTotal: Number(o.grand_total || 0),
        eligibleQuantity: qty,
        eligibleCartons: Math.round(cartons * 100) / 100
      });
    });
    eligibleOrders = eligibleOrders.slice(0, 80);

    submissionBatches = MN_DB.all('SubmissionBatches')
      .filter(sb => isAdmin || String(sb.sales_user_id) === String(principal.userId) || String(sb.created_by) === String(principal.userId))
      .sort((a, b) => Date.parse(b.submitted_at || b.submission_date || 0) - Date.parse(a.submitted_at || a.submission_date || 0))
      .slice(0, 80)
      .map(sb => {
        const su = sb.sales_user_id ? (usersById[String(sb.sales_user_id)] || {}) : {};
        const ap = sb.approved_by ? (usersById[String(sb.approved_by)] || {}) : {};
        return {
          submissionBatchId: sb.submission_batch_id,
          batchCode: sb.batch_code || '',
          submissionDate: sb.submission_date || '',
          salesUserId: sb.sales_user_id || '',
          salesUserName: su.full_name || '',
          submissionMode: sb.submission_mode || 'INDIVIDUAL',
          totalOrders: Number(sb.total_orders || 0),
          totalCartons: Number(sb.total_cartons || 0),
          totalQuantity: Number(sb.total_quantity || 0),
          approvedByName: ap.full_name || '',
          submittedAt: sb.submitted_at || '',
          batchStatus: sb.batch_status || '',
          notes: sb.notes || ''
        };
      });
  }

  const auditLogs = (isAdmin || mnAuthzHasPermission_(principal, 'AUDIT.READ'))
    ? MN_DB.all('AuditLogs')
        .slice(-120)
        .reverse()
        .map(a => {
          const u = a.actor_user_id ? (usersById[String(a.actor_user_id)] || {}) : {};
          return {
            auditLogId: a.audit_log_id,
            actorName: u.full_name || u.username || a.actor_user_id || 'SYSTEM',
            moduleCode: a.module_code || '',
            entityType: a.entity_type || '',
            entityId: a.entity_id || '',
            actionCode: a.action_code || '',
            occurredAt: a.occurred_at || '',
            reason: a.reason || ''
          };
        })
    : [];

  const systemSettings = (isAdmin || mnAuthzHasPermission_(principal, 'SYSTEM_SETTING.READ'))
    ? MN_DB.all('SystemSettings')
        .filter(ss => !/(PEPPER|SECRET|PASSWORD|TOKEN|HASH|PRIVATE)/i.test(String(ss.setting_key || '')))
        .map(ss => ({
          settingId: ss.setting_id,
          settingKey: ss.setting_key || '',
          settingValue: ss.setting_value || '',
          settingGroup: ss.setting_group || '',
          description: ss.description || '',
          updatedAt: ss.updated_at || '',
          version: Number(ss.version || 1)
        }))
    : [];

  return {
    success: true,
    notifications: myNotifications,
    unreadCount: unreadCount,
    workSchedules: workSchedules,
    salesBacklog: salesBacklog,
    submissionBatches: submissionBatches,
    eligibleOrders: eligibleOrders,
    auditLogs: auditLogs,
    systemSettings: systemSettings
  };
}

function mnOpsSaveWorkSchedule_(input, principal) {
  mnOpsIsStaffOrAdmin_(principal);
  input = input || {};
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  if (input.action === 'REVIEW' && input.scheduleId) {
    mnAssert_(isAdmin, 'Chỉ Admin được duyệt lịch làm việc.', 'FORBIDDEN');
    const decision = String(input.decision || input.schedule_status || '').trim().toUpperCase();
    mnAssert_(['APPROVED', 'REJECTED', 'CANCELLED'].includes(decision), 'Quyết định duyệt lịch không hợp lệ.');
    return MN_DB.withLock(() => {
      const row = MN_DB.byId('WorkSchedules', mnCatalogText_(input.scheduleId, 'lịch làm việc'));
      mnAssert_(row, 'Không tìm thấy lịch làm việc.');
      const updated = MN_DB.updateUnlocked_('WorkSchedules', row.schedule_id, {
        schedule_status: decision,
        approved_by: principal.userId,
        notes: [row.notes, String(input.notes || '').trim()].filter(Boolean).join(' · ')
      }, principal.userId, 'Duyệt lịch làm việc -> ' + decision).data;
      return { success: true, scheduleId: updated.schedule_id, status: updated.schedule_status };
    });
  }

  const targetUserId = isAdmin && input.user_id ? String(input.user_id).trim() : String(principal.userId);
  const targetUser = MN_DB.byId('Users', targetUserId);
  mnAssert_(targetUser && String(targetUser.status) === 'ACTIVE', 'Nhân sự không tồn tại hoặc đang khóa.');

  const workDate = mnCatalogText_(input.work_date || input.workDate, 'ngày làm việc').slice(0, 10);
  mnAssert_(/^\d{4}-\d{2}-\d{2}$/.test(workDate), 'Ngày làm việc phải theo định dạng YYYY-MM-DD.');
  const shiftCode = String(input.shift_code || input.shiftCode || 'DAY').trim().toUpperCase();
  const isWorking = input.is_working_day !== false && input.is_working_day !== 'false' && input.is_working_day !== '0';
  const startTime = String(input.start_time || (isWorking ? '08:00' : '')).trim();
  const endTime = String(input.end_time || (isWorking ? '17:00' : '')).trim();
  if (startTime && endTime) mnAssert_(startTime < endTime, 'Giờ kết thúc ca phải sau giờ bắt đầu.');

  return MN_DB.withLock(() => {
    const existing = MN_DB.all('WorkSchedules').find(w =>
      String(w.user_id) === targetUserId &&
      String(w.work_date).slice(0, 10) === workDate &&
      String(w.shift_code || 'DAY').toUpperCase() === shiftCode
    );
    const nextStatus = isAdmin ? String(input.schedule_status || 'APPROVED').trim().toUpperCase() : 'REQUESTED';
    mnAssert_(['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(nextStatus), 'Trạng thái lịch không hợp lệ.');

    const patch = {
      user_id: targetUserId,
      work_date: workDate,
      shift_code: shiftCode,
      is_working_day: isWorking,
      start_time: startTime,
      end_time: endTime,
      approved_by: nextStatus === 'APPROVED' ? principal.userId : '',
      schedule_status: nextStatus,
      notes: String(input.notes || '').trim()
    };
    if (existing) {
      const updated = MN_DB.updateUnlocked_('WorkSchedules', existing.schedule_id, patch, principal.userId, 'Cập nhật lịch làm việc').data;
      return { success: true, scheduleId: updated.schedule_id, status: updated.schedule_status };
    }
    const created = MN_DB.insertUnlocked_('WorkSchedules', Object.assign({ schedule_id: mnId_() }, patch), principal.userId).data;
    return { success: true, scheduleId: created.schedule_id, status: created.schedule_status };
  });
}

function mnOpsManageBacklogBatch_(input, principal) {
  mnOpsIsStaffOrAdmin_(principal);
  mnAuthzRequirePermission_(principal, 'ORDER.READ');
  input = input || {};
  const isAdmin = mnAuthzHasRole_(principal, 'ADMIN');

  if (input.action === 'REVIEW' && input.submissionBatchId) {
    mnAssert_(isAdmin, 'Chỉ Admin được duyệt đợt nộp sản lượng Sales.', 'FORBIDDEN');
    const decision = String(input.decision || '').trim().toUpperCase();
    mnAssert_(['APPROVED', 'REJECTED'].includes(decision), 'Quyết định duyệt đợt phải là APPROVED hoặc REJECTED.');
    return MN_DB.withLock(() => {
      const batch = MN_DB.byId('SubmissionBatches', mnCatalogText_(input.submissionBatchId, 'đợt gửi sản lượng'));
      mnAssert_(batch, 'Không tìm thấy đợt gửi sản lượng.');
      MN_DB.updateUnlocked_('SubmissionBatches', batch.submission_batch_id, {
        batch_status: decision,
        approved_by: principal.userId,
        notes: [batch.notes, String(input.notes || '').trim()].filter(Boolean).join(' · ')
      }, principal.userId, 'Duyệt đợt nộp sản lượng -> ' + decision);
      MN_DB.all('SalesBacklog').filter(b => String(b.submission_batch_id) === String(batch.submission_batch_id)).forEach(b => {
        MN_DB.updateUnlocked_('SalesBacklog', b.backlog_id, {
          backlog_status: decision === 'APPROVED' ? 'APPROVED' : 'PENDING'
        }, principal.userId, 'Đồng bộ trạng thái backlog');
      });
      return { success: true, submissionBatchId: batch.submission_batch_id, status: decision };
    });
  }

  const orderIds = Array.isArray(input.orderIds)
    ? Array.from(new Set(input.orderIds.map(x => String(x || '').trim()).filter(Boolean)))
    : [];
  mnAssert_(orderIds.length > 0 && orderIds.length <= 100, 'Chọn từ 1 đến 100 đơn đã giao để nộp sản lượng.');

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const today = Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyyy-MM-dd');
    const batchId = mnId_();
    const batchCode = 'SUB-' + Utilities.formatDate(new Date(), MN.DEFAULT_TIMEZONE, 'yyMMdd') + '-' + batchId.slice(0, 6).toUpperCase();
    const prodsById = {};
    MN_DB.all('Products').forEach(p => { prodsById[String(p.product_id)] = p; });
    const itemsAll = MN_DB.all('SalesOrderItems');
    const backlogsAll = MN_DB.all('SalesBacklog');
    const orderItems = {};
    itemsAll.forEach(it => {
      const oid = String(it.sales_order_id);
      if (!orderItems[oid]) orderItems[oid] = [];
      orderItems[oid].push(it);
    });

    const mode = String(input.submission_mode || 'INDIVIDUAL').trim().toUpperCase();
    mnAssert_(['INDIVIDUAL', 'CONSOLIDATED'].includes(mode), 'submission_mode phải là INDIVIDUAL hoặc CONSOLIDATED.');
    const ownerSalesId = mode === 'INDIVIDUAL'
      ? String(isAdmin && input.sales_user_id ? input.sales_user_id : principal.userId)
      : String(input.sales_user_id || '');

    let totalCartons = 0;
    let totalQuantity = 0;
    const itemRows = [];
    const newBacklogs = [];
    const updBacklogs = [];

    orderIds.forEach(oid => {
      const order = MN_DB.byId('SalesOrders', oid);
      mnAssert_(order && String(order.delivery_status) === 'DELIVERED', 'Đơn ' + oid + ' chưa giao thành công (DELIVERED).');
      const salesUid = String(order.sales_user_id || ownerSalesId || principal.userId);
      if (!isAdmin) {
        mnAssert_(salesUid === String(principal.userId), 'Bạn chỉ được nộp đơn thuộc phụ trách của mình.', 'FORBIDDEN');
      }
      const existingBl = backlogsAll.find(b => String(b.sales_order_id) === oid);
      if (existingBl) {
        mnAssert_(String(existingBl.backlog_status) === 'PENDING', 'Đơn ' + order.order_code + ' đã nộp sản lượng rồi.');
      }
      let qty = 0, cartons = 0;
      (orderItems[oid] || []).forEach(it => {
        const q = Number(it.quantity_delivered || it.quantity_confirmed || it.quantity_ordered || 0);
        const cq = Number((prodsById[String(it.product_id)] || {}).carton_quantity || 1);
        qty += q;
        cartons += cq > 0 ? (q / cq) : q;
      });
      cartons = Math.round(cartons * 100) / 100;
      totalQuantity += qty;
      totalCartons += cartons;

      itemRows.push({
        submission_item_id: mnId_(),
        submission_batch_id: batchId,
        sales_order_id: oid,
        sales_user_id: salesUid,
        quantity_submitted: qty,
        cartons_submitted: cartons,
        created_at: now
      });

      if (existingBl) {
        updBacklogs.push({
          id: existingBl.backlog_id,
          changes: {
            eligible_quantity: qty,
            eligible_cartons: cartons,
            backlog_status: 'SUBMITTED',
            submitted_at: now,
            submission_batch_id: batchId
          }
        });
      } else {
        newBacklogs.push({
          backlog_id: mnId_(),
          sales_order_id: oid,
          sales_user_id: salesUid,
          eligible_quantity: qty,
          eligible_cartons: cartons,
          backlog_status: 'SUBMITTED',
          eligible_at: order.updated_at || now,
          submitted_at: now,
          submission_batch_id: batchId
        });
      }
    });

    const batch = MN_DB.insertUnlocked_('SubmissionBatches', {
      submission_batch_id: batchId,
      batch_code: batchCode,
      submission_date: today,
      sales_user_id: ownerSalesId,
      submission_mode: mode,
      total_orders: orderIds.length,
      total_cartons: Math.round(totalCartons * 100) / 100,
      total_quantity: totalQuantity,
      created_by: principal.userId,
      approved_by: '',
      submitted_at: now,
      batch_status: 'SUBMITTED',
      export_file_url: '',
      notes: String(input.notes || '').trim()
    }, principal.userId).data;

    if (itemRows.length) MN_DB.batchInsertUnlocked_('SubmissionBatchItems', itemRows, principal.userId);
    if (newBacklogs.length) MN_DB.batchInsertUnlocked_('SalesBacklog', newBacklogs, principal.userId);
    updBacklogs.forEach(u => MN_DB.updateUnlocked_('SalesBacklog', u.id, u.changes, principal.userId, 'Link backlog to submission batch'));

    return {
      success: true,
      submissionBatchId: batch.submission_batch_id,
      batchCode: batch.batch_code,
      totalOrders: batch.total_orders,
      totalQuantity: batch.total_quantity,
      totalCartons: batch.total_cartons
    };
  });
}

function mnOpsMarkNotificationRead_(notificationId, markAll, principal) {
  mnAuthzRequirePrincipal_(principal);
  return MN_DB.withLock(() => {
    const now = mnNow_();
    let count = 0;
    if (markAll === true) {
      MN_DB.all('Notifications')
        .filter(n => String(n.user_id) === String(principal.userId) && String(n.notification_status) === 'UNREAD')
        .forEach(n => {
          MN_DB.updateUnlocked_('Notifications', n.notification_id, {
            notification_status: 'READ',
            read_at: now
          }, principal.userId, 'Mark all notifications read');
          count++;
        });
      return { success: true, markedCount: count };
    }
    const row = MN_DB.byId('Notifications', mnCatalogText_(notificationId, 'mã thông báo'));
    mnAssert_(row && String(row.user_id) === String(principal.userId), 'Không tìm thấy thông báo hợp lệ.', 'FORBIDDEN');
    if (String(row.notification_status) !== 'READ') {
      MN_DB.updateUnlocked_('Notifications', row.notification_id, {
        notification_status: 'READ',
        read_at: now
      }, principal.userId, 'Mark notification read');
      count = 1;
    }
    return { success: true, notificationId: row.notification_id, markedCount: count };
  });
}

function mnOpsSaveSystemSetting_(input, principal) {
  mnAuthzRequirePrincipal_(principal);
  mnAuthzRequirePermission_(principal, 'SYSTEM_SETTING.MANAGE');
  mnAssert_(mnAuthzHasRole_(principal, 'ADMIN'), 'Chỉ Admin được sửa cấu hình hệ thống.', 'FORBIDDEN');
  input = input || {};
  const settingKey = mnCatalogText_(input.setting_key || input.settingKey, 'khóa cấu hình').toUpperCase();
  mnAssert_(
    !/(PEPPER|SECRET|PASSWORD|TOKEN|KEY_HASH|PRIVATE)/i.test(settingKey),
    'Không được chỉnh sửa khóa bảo mật qua API cấu hình công khai.',
    'FORBIDDEN'
  );
  const rawVal = input.setting_value !== undefined ? input.setting_value : input.settingValue;
  mnAssert_(rawVal !== undefined && rawVal !== null, 'Thiếu giá trị cấu hình.');
  let jsonVal = '';
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    try {
      JSON.parse(trimmed);
      jsonVal = trimmed;
    } catch (_) {
      jsonVal = JSON.stringify(trimmed);
    }
  } else {
    jsonVal = JSON.stringify(rawVal);
  }
  const settingGroup = mnCatalogText_(input.setting_group || input.settingGroup || 'GENERAL', 'nhóm cấu hình').toUpperCase();
  const desc = String(input.description || '').trim();

  return MN_DB.withLock(() => {
    const now = mnNow_();
    const existing = MN_DB.all('SystemSettings').find(r => String(r.setting_key).toUpperCase() === settingKey);
    if (existing) {
      const updated = MN_DB.updateUnlocked_('SystemSettings', existing.setting_id, {
        setting_value: jsonVal,
        setting_group: settingGroup,
        description: desc || existing.description || '',
        updated_by: principal.userId,
        updated_at: now,
        version: Number(existing.version || 0) + 1
      }, principal.userId, 'Update SystemSetting ' + settingKey).data;
      if (typeof mnCatalogInvalidateStorefrontCache_ === 'function') mnCatalogInvalidateStorefrontCache_();
      return { success: true, settingId: updated.setting_id, settingKey: updated.setting_key, version: updated.version };
    }
    const created = MN_DB.insertUnlocked_('SystemSettings', {
      setting_id: mnId_(),
      setting_key: settingKey,
      setting_value: jsonVal,
      setting_group: settingGroup,
      description: desc,
      updated_by: principal.userId,
      updated_at: now,
      version: 1
    }, principal.userId).data;
    if (typeof mnCatalogInvalidateStorefrontCache_ === 'function') mnCatalogInvalidateStorefrontCache_();
    return { success: true, settingId: created.setting_id, settingKey: created.setting_key, version: created.version };
  });
}
