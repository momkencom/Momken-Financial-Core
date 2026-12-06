FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet restore Mfc.Api.csproj
RUN dotnet publish Mfc.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
COPY --from=build /app/publish .
RUN mkdir -p /var/lib/mfc/keys && chown $APP_UID:$APP_UID /var/lib/mfc/keys
USER $APP_UID
ENTRYPOINT ["dotnet", "Mfc.Api.dll"]
