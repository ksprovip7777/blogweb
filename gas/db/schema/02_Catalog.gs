/**
 * MN_PPTANSAIGON – Catalog, pricing, tax and delivery-fee schema
 * Source: DATA-DICTIONARY-MN-PPTANSAIGON.md §4.3
 * VAT and delivery policies remain admin-configurable; no hard-coded tax/fee rates.
 */
const MN_SCHEMA_CATALOG = {
  Categories: {
    pk:'category_id',
    columns:[
      C('category_id','ID',true),C('category_code','TEXT',true),C('category_name','TEXT',true),
      C('parent_category_id','ID',false),C('description','TEXT',false),
      C('sort_order','INT',true),C('image_url','URL',false),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('category_code')],
    foreignKeys:[
      FK('parent_category_id','Categories','category_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  Units: {
    pk:'unit_id',
    columns:[
      C('unit_id','ID',true),C('unit_code','TEXT',true),C('unit_name','TEXT',true),
      C('description','TEXT',false),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('unit_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  Products: {
    pk:'product_id',
    columns:[
      C('product_id','ID',true),C('sku','TEXT',true),C('barcode','TEXT',false),
      C('product_name','TEXT',true),C('category_id','ID',true),C('unit_id','ID',true),
      C('brand','TEXT',false),C('material','TEXT',false),C('volume_ml','DECIMAL',false),
      C('length_mm','DECIMAL',false),C('width_mm','DECIMAL',false),C('height_mm','DECIMAL',false),
      C('weight_gram','DECIMAL',false),C('carton_quantity','DECIMAL',false),
      C('carton_weight_kg','DECIMAL',false),C('description','TEXT',false),
      C('specifications_json','JSON',false),C('main_image_url','URL',false),
      C('gallery_json','JSON',false),C('is_featured','BOOL',true),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('sku')],
    foreignKeys:[
      FK('category_id','Categories','category_id'),FK('unit_id','Units','unit_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ]
  },
  PriceLists: {
    pk:'price_list_id',
    columns:[
      C('price_list_id','ID',true),C('price_list_code','TEXT',true),
      C('price_list_name','TEXT',true),C('customer_type','TEXT',false),
      C('currency','TEXT',true,{default:'VND'}),C('valid_from','TS',true),
      C('valid_to','TS',false),C('priority','INT',true),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    unique:[UK('price_list_code')],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)]
  },
  PriceListItems: {
    pk:'price_item_id',
    columns:[
      C('price_item_id','ID',true),C('price_list_id','ID',true),
      C('product_id','ID',true),C('unit_id','ID',true),C('unit_price','MONEY',true),
      C('min_quantity','DECIMAL',false),C('max_quantity','DECIMAL',false),
      C('valid_from','TS',false),C('valid_to','TS',false),C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('price_list_id','PriceLists','price_list_id'),
      FK('product_id','Products','product_id'),FK('unit_id','Units','unit_id'),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row){
      if(row.min_quantity!=='' && row.min_quantity!==null && row.min_quantity!==undefined &&
         row.max_quantity!=='' && row.max_quantity!==null && row.max_quantity!==undefined)
        mnAssert_(row.min_quantity<=row.max_quantity,'min_quantity không được lớn hơn max_quantity.');
      if(row.valid_from && row.valid_to)
        mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực giá không hợp lệ.');
    }
  },
  TaxRules: {
    pk:'tax_rule_id',
    columns:[
      C('tax_rule_id','ID',true),C('rule_name','TEXT',true),C('customer_type','TEXT',false),
      C('product_id','ID',false),C('tax_rate','DECIMAL',true),C('tax_included','BOOL',true),
      C('priority','INT',true),C('valid_from','TS',true),C('valid_to','TS',false),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[
      FK('product_id','Products','product_id',true),
      FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)
    ],
    validate:function(row){
      mnAssert_(row.tax_rate>=0,'tax_rate không được âm.');
      if(row.valid_to) mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực VAT không hợp lệ.');
      mnAssert_(!!row.customer_type || !!row.product_id,
        'TaxRules phải áp dụng theo customer_type hoặc product_id (hoặc cả hai).');
    }
  },
  DeliveryFeeRules: {
    pk:'fee_rule_id',
    columns:[
      C('fee_rule_id','ID',true),C('rule_name','TEXT',true),C('delivery_type','TEXT',true),
      C('zone_code','TEXT',false),C('min_distance_km','DECIMAL',false),
      C('max_distance_km','DECIMAL',false),C('base_fee','MONEY',true),
      C('fee_per_km','MONEY',false),C('min_fee','MONEY',false),
      C('free_shipping_threshold','MONEY',false),C('surcharge_json','JSON',false),
      C('priority','INT',true),C('valid_from','TS',true),C('valid_to','TS',false),
      C('status','TEXT',true),
      C('created_at','TS',true),C('created_by','ID',false),
      C('updated_at','TS',true),C('updated_by','ID',false)
    ],
    foreignKeys:[FK('created_by','Users','user_id',true),FK('updated_by','Users','user_id',true)],
    validate:function(row){
      if(row.min_distance_km!=='' && row.min_distance_km!==null && row.min_distance_km!==undefined &&
         row.max_distance_km!=='' && row.max_distance_km!==null && row.max_distance_km!==undefined)
        mnAssert_(row.min_distance_km<=row.max_distance_km,'Khoảng cách tối thiểu không được lớn hơn tối đa.');
      if(row.valid_to) mnAssert_(Date.parse(row.valid_from)<=Date.parse(row.valid_to),'Khoảng hiệu lực phí giao không hợp lệ.');
    }
  }
};
function mnRegisterCatalogSchema_(){ MN_SCHEMA.registerModule('CATALOG','1.0.0',MN_SCHEMA_CATALOG); }
