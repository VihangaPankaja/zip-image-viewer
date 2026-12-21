import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { ResponseValidationPlugin } from "@orpc/contract/plugins";
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCReactQueryUtils } from "@orpc/react-query";
import { serverContract } from "../../../shared/contracts";

type WorkspaceRpcClient = ContractRouterClient<typeof serverContract>;

const rpcLink = new RPCLink({
  plugins: [new ResponseValidationPlugin(serverContract)],
  url: new URL("/rpc", window.location.origin).toString(),
});

export const workspaceRpcClient = createORPCClient<WorkspaceRpcClient>(rpcLink);
export const workspaceRpc = createORPCReactQueryUtils(workspaceRpcClient);
