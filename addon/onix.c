// Only execute() runs on the libuv worker pool. JS values stay on the event loop.
#define NAPI_VERSION 8
#include <node_api.h>
#include <stdlib.h>
#include <string.h>
#include "libonix.h"

typedef struct {
    const char *name;
    char *(*call)(char *);
} operation;

static operation operations[] = {
    {"WarmSchemas", WarmSchemas}, {"Sign", Sign}, {"SignValidator", SignValidator},
    {"SchemaValidator", SchemaValidator}, {"Registry", Registry},
    {"Encrypt", Encrypt}, {"Decrypt", Decrypt}
};

typedef struct {
    napi_async_work work;
    napi_deferred deferred;
    const operation *op;
    char *output;
    char input[];
} job;

static void execute(napi_env env, void *data) {
    (void)env;
    job *j = data;
    j->output = j->op->call(j->input);
}

static void dispose(napi_env env, job *j) {
    if (j->output) Release(j->output);
    if (j->work) napi_delete_async_work(env, j->work);
    free(j);
}

static void complete(napi_env env, napi_status status, void *data) {
    job *j = data;
    napi_value result;
    if (status == napi_ok && j->output &&
        napi_create_string_utf8(env, j->output, NAPI_AUTO_LENGTH, &result) == napi_ok) {
        napi_resolve_deferred(env, j->deferred, result);
    } else {
        napi_value message, error;
        if (napi_create_string_utf8(env, "ONIX native call failed", NAPI_AUTO_LENGTH, &message) == napi_ok &&
            napi_create_error(env, NULL, message, &error) == napi_ok)
            napi_reject_deferred(env, j->deferred, error);
    }
    dispose(env, j);
}

static napi_value submit(napi_env env, napi_callback_info info) {
    napi_value arg, name, promise;
    size_t argc = 1, len, copied;
    void *data;
    if (napi_get_cb_info(env, info, &argc, &arg, NULL, &data) != napi_ok ||
        argc != 1 || napi_get_value_string_utf8(env, arg, NULL, 0, &len) != napi_ok ||
        len >= SIZE_MAX - sizeof(job)) {
        napi_throw_type_error(env, NULL, "Expected a JSON string");
        return NULL;
    }
    job *j = calloc(1, sizeof(job) + len + 1);
    if (!j) {
        napi_throw_error(env, NULL, "Unable to allocate ONIX request");
        return NULL;
    }
    j->op = data;
    if (napi_get_value_string_utf8(env, arg, j->input, len + 1, &copied) != napi_ok ||
        copied != len || memchr(j->input, 0, len) ||
        napi_create_string_utf8(env, j->op->name, NAPI_AUTO_LENGTH, &name) != napi_ok ||
        napi_create_async_work(env, NULL, name, execute, complete, j, &j->work) != napi_ok ||
        napi_create_promise(env, &j->deferred, &promise) != napi_ok ||
        napi_queue_async_work(env, j->work) != napi_ok) {
        dispose(env, j);
        napi_throw_error(env, NULL, "Unable to submit ONIX request");
        return NULL;
    }
    return promise;
}

static napi_value init(napi_env env, napi_value exports) {
    for (size_t i = 0; i < sizeof(operations)/sizeof(operations[0]); ++i) {
        operation *op = &operations[i];
        napi_value fn;
        if (napi_create_function(env, op->name, NAPI_AUTO_LENGTH, submit, op, &fn) != napi_ok ||
            napi_set_named_property(env, exports, op->name, fn) != napi_ok) {
            napi_throw_error(env, NULL, "Cannot initialize ONIX addon");
            return NULL;
        }
    }
    return exports;
}

NAPI_MODULE(onix, init)
